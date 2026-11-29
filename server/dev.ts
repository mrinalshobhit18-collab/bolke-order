/**
 * Development entry: the API only, behind the Vite proxy. The address is fixed
 * so that HOST or PORT in .env cannot break the proxy.
 */
import { createApp } from './app'
import { startServer } from './serve'

startServer(createApp({ log: console.log }), { hostname: '127.0.0.1', port: 8787 })
