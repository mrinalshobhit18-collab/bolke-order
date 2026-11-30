/** Line icons on a 24 x 24 grid. */
import { LOGOS, type LogoName } from './logos'

const PATHS: Record<string, string> = {
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5 11a7 7 0 0 0 14 0M12 18v3M8 21h8',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  split: 'M4 5h7v6H4zM13 13h7v6h-7zM15 5h5v4M20 9l-2-2M9 19H4v-4M4 15l2 2',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM16 16l5 5',
  tag: 'M3 12V4h8l10 10-8 8ZM7.5 8.5h.01',
  spark: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2ZM19 17v4M17 19h4',
  alert: 'M12 4 2.5 20h19ZM12 10v4M12 17h.01',
  user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM4 21c1-5 15-5 16 0',
  check: 'M4 4h16v16H4ZM8 12l3 3 5-6',
  receipt: 'M6 3h12v18l-2-1.500-2 1.500-2-1.500-2 1.500-2-1.500-2 1.500ZM9 8h6M9 12h6M9 16h3',
  share: 'M21 3 10 14M21 3l-7 18-4-7-7-4Z',
  printer: 'M7 8V3h10v5M7 17H4V8h16v9h-3M7 14h10v7H7Z',
  database: 'M4 6c0-4 16-4 16 0s-16 4-16 0ZM4 6v12c0 4 16 4 16 0V6M4 12c0 4 16 4 16 0',
}

export function Icon({ name }: { name: string }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  )
}

export function Logo({ name }: { name: LogoName }) {
  return (
    <svg className="logo" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d={LOGOS[name]} />
    </svg>
  )
}

/** The app's own mark: a speech wave inside a square. */
export function Mark() {
  return (
    <svg className="mark" viewBox="0 0 24 24" aria-hidden="true">
      <rect width="24" height="24" rx="4" fill="#b6ff2e" />
      <path
        d="M5 10v4M8.500 7v10M12 4.500v15M15.500 8v8M19 10.500v3"
        stroke="#050505"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  )
}
