import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/** Nothing in the app bundle may reach for a key or import the server function. */
const FORBIDDEN = [/API_KEY/, /process\.env/, /(?:from|import)\s*\(?\s*['"][./]*\/api\//]

const breaks = (source: string) => FORBIDDEN.some((pattern) => pattern.test(source))

describe('key guard', () => {
  it('detects each kind of leak', () => {
    expect(breaks('const key = import.meta.env.VITE_GROQ_API_KEY')).toBe(true)
    expect(breaks('process.env.ANYTHING')).toBe(true)
    expect(breaks("import { resolveProvider } from '../../api/_llm'")).toBe(true)
    expect(breaks("await import('../../api/parse')")).toBe(true)
    expect(breaks("fetch('/api/parse')")).toBe(false)
  })

  it('finds no leak anywhere in src/', () => {
    const root = fileURLToPath(new URL('../../src/', import.meta.url))
    const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((file) =>
      /\.(ts|tsx|json)$/.test(file),
    )

    expect(files.length).toBeGreaterThan(10)
    expect(files.filter((file) => breaks(readFileSync(join(root, file), 'utf8')))).toEqual([])
  })
})
