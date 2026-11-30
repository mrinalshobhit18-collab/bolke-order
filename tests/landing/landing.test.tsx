// @vitest-environment jsdom
/**
 * The landing page makes claims about the app. These tests fail when the page
 * and the product drift apart.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { SEED_PRODUCTS } from '../../src/catalogue/seed/products'
import copy from '../../src/landing/copy'
import { DEMO_LINES, DEMO_TOTAL } from '../../src/landing/demo'
import { Landing } from '../../src/landing/Landing'
import { createLine, offeredCandidates } from '../../src/order/lines'
import { totalPaise } from '../../src/order/pricing'
import { resolveItems } from '../../src/parser/resolve'
import { APP_PATH, isAppPath } from '../../src/routes'
import { setup } from '../catalogue/helpers'
import { order, parsed } from '../order/fixtures'

afterEach(cleanup)

// From the project root: under jsdom, `import.meta.url` is not a file path.
const fileOf = (path: string) => resolve(process.cwd(), path)

describe('routes', () => {
  it('serves the app at /app only', () => {
    expect(['/app', '/app/'].every(isAppPath)).toBe(true)
    expect(['/', '/apple', '/app/x', '/other'].some(isAppPath)).toBe(false)
  })

  it('has a Vercel rewrite for the app path, and leaves /api alone', () => {
    const { rewrites } = JSON.parse(readFileSync(fileOf('vercel.json'), 'utf8')) as {
      rewrites: Array<{ source: string; destination: string }>
    }

    expect(rewrites).toEqual([
      { source: APP_PATH, destination: '/index.html' },
      { source: `${APP_PATH}/`, destination: '/index.html' },
    ])
  })
})

describe('the sample order', () => {
  it('uses the prices in the seed catalogue', () => {
    for (const line of DEMO_LINES) {
      const variant = SEED_PRODUCTS.find((product) => product.id === line.productId)?.variants.find(
        (item) => item.id === line.variantId,
      )
      expect((variant?.pricePaise ?? 0) * line.packs, line.variantId).toBe(line.rupees * 100)
    }
    expect(DEMO_TOTAL).toBe(443)
    expect(copy.how.parchi.lines).toHaveLength(DEMO_LINES.length)
  })

  it('behaves as the page says: two lines are added and Saffola is asked about', async () => {
    const { repository } = await setup()
    const result = await resolveItems(
      order([
        parsed('Ek kilo cheeni', 'cheeni', { measure: { value: 1, unit: 'kg' } }),
        parsed('do packet Maggi', 'Maggi', { count: 2, countUnit: 'packet' }),
        parsed('do litre Saffola', 'Saffola', {
          measure: { value: 2, unit: 'l' },
          confidence: 0.6,
        }),
      ]),
      repository,
    )
    if (!result.ok) throw new Error('the catalogue could not be read')
    const lines = result.items.map((item, index) => createLine(`line-${index}`, item, 'hi'))

    expect(lines.map((line) => line.status)).toEqual(['accepted', 'accepted', 'pending'])
    expect(offeredCandidates(result.items[2]!.lookup).map((item) => item.productId).sort()).toEqual(
      ['safola-gold', 'safola-total'],
    )
    // Choosing the product is enough: no number of packs is asked for.
    expect(result.items[2]!.confirmReasons).not.toContain('unclear_quantity')
    // 45 and 28. The third line joins only when the owner answers.
    expect(totalPaise(lines)).toBe(7300)
  })

  it('states the real number of preloaded products', () => {
    const count = SEED_PRODUCTS.filter((product) => !product.retired).length
    const card = copy.capabilities.items.find((item) => item.title === 'Catalogue matching')

    expect(card?.body).toContain(`${count} preloaded products`)
  })
})

describe('the landing page', () => {
  it('has every section headline', () => {
    render(<Landing />)
    const headlines = screen.getAllByRole('heading', { level: 2 }).map((node) => node.textContent)

    expect(headlines).toEqual([
      copy.problem.title,
      copy.solution.title,
      copy.showcase.title,
      copy.how.title,
      copy.capabilities.title,
      copy.stack.title,
      copy.architecture.title,
      copy.privacy.title,
      copy.engineering.title,
      copy.impact.title,
      copy.roadmap.title,
      copy.final.title,
    ])
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'Your Voice. Your Language. Your Kirana.',
    )
  })

  it('sends every way into the product to the real app', () => {
    render(<Landing />)
    const buttons = screen.getAllByRole('link', { name: /Try Bolke Order/ })

    // The navigation, the hero and the last call to action.
    expect(buttons).toHaveLength(3)
    for (const link of [
      ...buttons,
      screen.getByRole('link', { name: /Open full screen/ }),
      screen.getByRole('link', { name: 'Open the app' }),
    ]) {
      expect(link.getAttribute('href')).toBe(APP_PATH)
    }
  })

  it('has a target for every link within the page', () => {
    const { container } = render(<Landing />)
    const targets = [...container.querySelectorAll('a[href^="#"]')].map(
      (link) => link.getAttribute('href')!.slice(1),
    )

    expect(targets.length).toBeGreaterThan(6)
    expect(targets.filter((id) => !container.querySelector(`#${id}`))).toEqual([])
  })

  it('shows only screen captures that exist', () => {
    const { container } = render(<Landing />)
    const sources = [...container.querySelectorAll('img')].map((image) => image.getAttribute('src')!)

    expect(sources.length).toBeGreaterThan(0)
    const stages = copy.solution.stages.map((stage) => `/landing/${stage.image}.webp`)
    for (const source of [...sources, ...stages]) {
      expect(existsSync(fileOf(`public${source}`)), source).toBe(true)
    }
  })

  it('switches workflow stages and the phone menu', () => {
    const { container } = render(<Landing />)
    const menu = screen.getByRole('button', { name: 'Menu' })
    fireEvent.click(menu)
    expect(menu.getAttribute('aria-expanded')).toBe('true')

    fireEvent.click(screen.getByRole('button', { name: /3 · GENERATE/ }))
    expect(container.querySelector('.flow-view img')?.getAttribute('src')).toBe(
      '/landing/app-parchi.webp',
    )

    fireEvent.click(screen.getByRole('button', { name: /Quantities are checked/ }))
    expect(container.querySelector('.terminal-body')?.textContent).toContain('Safety checks')
  })

  it('does not offer unbuilt features as working', () => {
    const working = copy.capabilities.items.filter((item) => item.status !== 'planned')
    const titles = working.map((item) => item.title.toLowerCase()).join(' ')

    expect(titles).not.toMatch(/inventory|history|upi|spoken repl|pwa/)
    expect(JSON.stringify(copy.stack)).not.toMatch(/tailwind|pwa/i)
  })
})
