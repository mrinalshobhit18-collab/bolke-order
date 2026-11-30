/** Pieces shared by the sections. */
import type { CSSProperties, ReactNode } from 'react'
import { APP_PATH } from '../routes'
import copy from './copy'
import { useReveal } from './motion'

export function Reveal({
  children,
  className = '',
  delay = 0,
}: {
  children: ReactNode
  className?: string
  /** Milliseconds, to stagger neighbours. */
  delay?: number
}) {
  const ref = useReveal<HTMLDivElement>()
  return (
    <div
      ref={ref}
      className={`reveal ${className}`}
      style={{ '--delay': `${delay}ms` } as CSSProperties}
    >
      {children}
    </div>
  )
}

export function Section({
  id,
  eyebrow,
  title,
  lede,
  tone = '',
  children,
}: {
  id: string
  eyebrow: string
  title: string
  lede: string
  tone?: string
  children: ReactNode
}) {
  return (
    <section id={id} className={`section ${tone}`} aria-labelledby={`${id}-title`}>
      <div className="wrap">
        <Reveal className="section-head">
          <p className="eyebrow">{eyebrow}</p>
          <h2 id={`${id}-title`}>{title}</h2>
          <p className="lede">{lede}</p>
        </Reveal>
        {children}
      </div>
    </section>
  )
}

/** The way into the real app. A plain link, so that it loads as its own page. */
export function TryButton({ className = '' }: { className?: string }) {
  return (
    <a className={`btn btn-lime ${className}`} href={APP_PATH}>
      {copy.common.tryNow}
      <span aria-hidden="true">→</span>
    </a>
  )
}

/** A phone around a screen: a captured image, or the live app. */
export function Phone({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`phone-frame ${className}`}>
      <div className="phone-speaker" aria-hidden="true" />
      <div className="phone-screen">{children}</div>
    </div>
  )
}

/** A real capture of the app, from public/landing. All are 780 x 1560. */
export function Screen({ name, alt, eager = false }: { name: string; alt: string; eager?: boolean }) {
  return (
    <img
      src={`/landing/${name}.webp`}
      alt={alt}
      width={780}
      height={1560}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
    />
  )
}

export function Wave({ bars = 24 }: { bars?: number }) {
  return (
    <span className="wave" aria-hidden="true">
      {Array.from({ length: bars }, (_, index) => (
        <i key={index} style={{ '--i': index } as CSSProperties} />
      ))}
    </span>
  )
}
