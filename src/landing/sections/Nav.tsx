import { useState } from 'react'
import { Mark } from '../art/Icon'
import copy from '../copy'
import { TryButton } from '../parts'

export function Nav() {
  const [open, setOpen] = useState(false)
  const { nav, common } = copy

  return (
    <header className="nav">
      <div className="wrap nav-row">
        <a className="brand" href="#top">
          <Mark />
          {common.brand}
        </a>
        <nav
          id="nav-links"
          className={open ? 'nav-links open' : 'nav-links'}
          aria-label={nav.label}
        >
          {nav.links.map((link) => (
            <a key={link.id} href={`#${link.id}`} onClick={() => setOpen(false)}>
              {link.label}
            </a>
          ))}
        </nav>
        <TryButton className="btn-small" />
        <button
          type="button"
          className="nav-toggle"
          aria-expanded={open}
          aria-controls="nav-links"
          onClick={() => setOpen(!open)}
        >
          {open ? nav.close : nav.menu}
        </button>
      </div>
    </header>
  )
}
