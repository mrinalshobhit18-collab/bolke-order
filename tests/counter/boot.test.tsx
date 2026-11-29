// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import App from '../../src/App'
import { CatalogueDB } from '../../src/catalogue/db'
import { SEED_PRODUCTS } from '../../src/catalogue/seed/products'

afterEach(cleanup)

describe('starting the app', () => {
  it('loads the item list, then shows the Counter List', async () => {
    render(
      <StrictMode>
        <App />
      </StrictMode>,
    )

    expect(screen.getByText('Opening your item list…')).toBeTruthy()
    expect(await screen.findByRole('textbox', { name: 'Type the order' })).toBeTruthy()
    const db = new CatalogueDB()
    expect(await db.seedProducts.count()).toBe(SEED_PRODUCTS.length)
    db.close()
  })
})
