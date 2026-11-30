import { StrictMode, type ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import { isAppPath } from './routes'

/** Each page is its own chunk: the app never loads the landing page, or back. */
const load = (): Promise<{ default: ComponentType }> =>
  isAppPath(window.location.pathname)
    ? import('./app-entry.tsx')
    : import('./landing/entry.tsx')

const root = createRoot(document.getElementById('root')!)

void load().then(({ default: Page }) =>
  root.render(
    <StrictMode>
      <Page />
    </StrictMode>,
  ),
)
