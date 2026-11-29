import { existsSync } from 'node:fs'

/** Variables already in the environment win, as with `node --env-file`. */
export function loadEnvIfPresent(path: string): void {
  if (existsSync(path)) process.loadEnvFile(path)
}
