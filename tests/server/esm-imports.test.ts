/**
 * Vercel runs the functions in api/ as plain Node ES modules, which load a
 * relative import only when it names the file with its extension. Dev, Docker
 * and these tests do not need it, so only this test notices a missing one.
 */
import { readFileSync } from 'node:fs'
import { posix } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const ENTRIES = ['api/parse.ts', 'api/transcribe.ts']

/** Relative imports that are still there when compiled: `import type` is not. */
function runtimeImports(source: string): string[] {
  const statements = source.matchAll(
    /^(?:import|export)\b(?!\s+type\b)(?:[^'"]*?\bfrom)?\s*['"](\.[^'"]+)['"]/gm,
  )
  return [...statements].map((match) => match[1]!)
}

function missingExtensions(): { checked: string[]; missing: string[] } {
  const root = new URL('../../', import.meta.url)
  const checked = new Set<string>()
  const missing: string[] = []
  const queue = [...ENTRIES]

  for (let file = queue.pop(); file; file = queue.pop()) {
    if (checked.has(file)) continue
    checked.add(file)
    const source = readFileSync(fileURLToPath(new URL(file, root)), 'utf8')
    for (const path of runtimeImports(source)) {
      if (!path.endsWith('.js')) missing.push(`${file}: ${path}`)
      // Followed either way, so that one run reports every file.
      queue.push(`${posix.join(posix.dirname(file), path.replace(/\.js$/, ''))}.ts`)
    }
  }
  return { checked: [...checked], missing: missing.sort() }
}

describe('imports of the Vercel functions', () => {
  it('reads runtime imports and skips type imports', () => {
    const source = [
      "import { a } from './a'",
      "import type { B } from './b'",
      "import {\n  c,\n} from '../c.js'",
      "export { d } from './d'",
      "import './e'",
      "import { f } from 'package'",
    ].join('\n')

    expect(runtimeImports(source)).toEqual(['./a', '../c.js', './d', './e'])
  })

  it('name each file with its .js extension', () => {
    const { checked, missing } = missingExtensions()

    expect(checked).toContain('src/catalogue/seed/products.ts')
    expect(missing).toEqual([])
  })
})
