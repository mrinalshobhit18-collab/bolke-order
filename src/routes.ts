/**
 * The two pages. The landing page is at `/`, and the ordering app is at `/app`.
 * Moving between them is a full page load, so that the styles of one never
 * reach the other. A new path here also needs a rewrite in vercel.json.
 */
export const LANDING_PATH = '/'
export const APP_PATH = '/app'

export const isAppPath = (path: string): boolean =>
  path === APP_PATH || path === `${APP_PATH}/`
