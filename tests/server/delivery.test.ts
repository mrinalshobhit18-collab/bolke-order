/** Checks the run-target settings that no other test would catch breaking. */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadEnvIfPresent } from '../../scripts/load-env'
import viteConfig from '../../vite.config'
import evalConfig from '../../vitest.eval.config'

const read = (name: string) =>
  readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n')

const lines = (name: string) =>
  read(name)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'))

describe('docker compose', () => {
  const compose = read('docker-compose.yml')

  it('publishes the port to this computer only', () => {
    expect(compose).toContain("- '127.0.0.1:8080:8080'")
    expect(compose.match(/:8080:8080/g)).toHaveLength(1)
  })

  it('reads .env at runtime and fixes the address inside the container', () => {
    expect(compose).toMatch(/env_file: \.env\n/)
    expect(compose).toContain("PORT: '8080'")
    expect(compose).toContain('HOST: 0.0.0.0')
  })

  it('quotes the health check script, which would otherwise be read as a YAML map', () => {
    expect(compose).toMatch(/^ +- "fetch\([^"\n]+"$/m)
  })

  it('keeps keys out of the image', () => {
    expect(lines('.dockerignore')).toEqual(
      expect.arrayContaining(['.env*', '**/.env*', 'node_modules', '.git', 'dist']),
    )
    expect(read('Dockerfile')).not.toMatch(/API_KEY|^ARG /m)
  })

  it('builds on node 22 and runs without root', () => {
    const dockerfile = read('Dockerfile')
    expect(dockerfile.match(/^FROM node:22-alpine/gm)).toHaveLength(2)
    expect(dockerfile).toMatch(/^USER node$/m)
  })
})

describe('env files', () => {
  it('lists every variable in .env.example, with no values', () => {
    expect(lines('.env.example')).toEqual([
      'GROQ_API_KEY=',
      'GEMINI_API_KEY=',
      'SARVAM_API_KEY=',
      'LLM_PROVIDER=',
      'LLM_MODEL=',
    ])
  })

  it('ignores .env and the server bundle in git', () => {
    expect(lines('.gitignore')).toEqual(expect.arrayContaining(['.env', 'dist-server']))
  })
})

describe('local development', () => {
  it('proxies the API, including WebSockets, to the dev server', () => {
    expect(viteConfig).toMatchObject({
      server: { proxy: { '/api': { target: 'http://127.0.0.1:8787', ws: true } } },
    })
    expect(read('server/dev.ts')).toMatch(/hostname: '127\.0\.0\.1', port: 8787/)
  })

  // `tsx watch` reads stdin. On Windows, under concurrently, the server it starts
  // then never gets as far as listening.
  it("restarts the dev API with Node's own watch mode", () => {
    expect(read('package.json')).toContain('"dev:api": "node --watch --import tsx ')
  })

  it('gives the dev API and the eval the same key file', () => {
    expect(read('package.json')).toContain('--env-file-if-exists=.env server/dev.ts')
    expect(evalConfig.test?.setupFiles).toContain('./scripts/load-env.setup.ts')
  })

  it('keeps unit tests away from the key file', () => {
    expect(read('vitest.config.ts')).not.toContain('load-env')
  })
})

describe('loadEnvIfPresent', () => {
  const folder = mkdtempSync(join(tmpdir(), 'bolke-env-'))
  const file = join(folder, '.env')
  writeFileSync(file, 'BOLKE_FROM_FILE=file\nBOLKE_ALREADY_SET=file\n')

  afterEach(() => {
    vi.unstubAllEnvs()
    delete process.env.BOLKE_FROM_FILE
  })

  it('loads the file without replacing what the environment already has', () => {
    vi.stubEnv('BOLKE_ALREADY_SET', 'environment')

    loadEnvIfPresent(file)

    expect(process.env.BOLKE_FROM_FILE).toBe('file')
    expect(process.env.BOLKE_ALREADY_SET).toBe('environment')
    rmSync(file)
  })

  it('does nothing when there is no file', () => {
    expect(() => loadEnvIfPresent(join(folder, 'absent'))).not.toThrow()
  })
})
