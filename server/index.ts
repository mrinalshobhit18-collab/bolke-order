/** Production entry: the built web app and the API on one port. */
import { fileURLToPath } from 'node:url'
import { createApp } from './app'
import { startServer } from './serve'

// This file is bundled into dist-server/, which sits beside dist/.
const staticRoot = fileURLToPath(new URL('../dist/', import.meta.url))

startServer(createApp({ staticRoot, log: console.log }), {
  hostname: process.env.HOST?.trim() || '0.0.0.0',
  port: Number(process.env.PORT) || 8080,
})
