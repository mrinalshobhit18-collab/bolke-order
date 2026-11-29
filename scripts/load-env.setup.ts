/** Gives the live eval the same .env that development and Docker use. */
import { fileURLToPath } from 'node:url'
import { loadEnvIfPresent } from './load-env'

loadEnvIfPresent(fileURLToPath(new URL('../.env', import.meta.url)))
