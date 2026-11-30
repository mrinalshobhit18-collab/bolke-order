/**
 * Small motion helpers. Everything is visible without them: content is hidden
 * only once it is certain that it can be revealed again.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

const REDUCED = '(prefers-reduced-motion: reduce)'

const reducedQuery = () => window.matchMedia?.(REDUCED)

export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const query = reducedQuery()
      query?.addEventListener('change', onChange)
      return () => query?.removeEventListener('change', onChange)
    },
    () => reducedQuery()?.matches ?? false,
  )
}

/** Fades an element up when it first scrolls into view. */
export function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null)

  useEffect(() => {
    const element = ref.current
    if (!element || typeof IntersectionObserver === 'undefined') return
    // Already on screen: hiding it now would make it flash.
    if (element.getBoundingClientRect().top < window.innerHeight) return
    element.dataset.reveal = 'hidden'
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return
        element.dataset.reveal = 'shown'
        observer.disconnect()
      },
      { rootMargin: '0px 0px -8% 0px' },
    )
    observer.observe(element)
    return () => {
      observer.disconnect()
      delete element.dataset.reveal
    }
  }, [])

  return ref
}

/** True while the element is on screen, or near it by `margin`. */
export function useInView<T extends HTMLElement>(margin = '0px') {
  const ref = useRef<T>(null)
  const [inView, setInView] = useState(false)

  useEffect(() => {
    const element = ref.current
    if (!element || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry?.isIntersecting ?? false),
      { rootMargin: margin },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [margin])

  return [ref, inView] as const
}

/**
 * Writes how far the page has scrolled into `--scroll`, in pixels, for CSS
 * parallax. It stops once `limit` is passed, and never renders React again.
 */
export function useParallax<T extends HTMLElement>(limit = 900) {
  const ref = useRef<T>(null)
  const reduced = useReducedMotion()

  useEffect(() => {
    const element = ref.current
    if (!element || reduced) return
    let frame = 0
    const write = () => {
      frame = 0
      element.style.setProperty('--scroll', String(Math.min(window.scrollY, limit)))
    }
    const onScroll = () => {
      frame ||= requestAnimationFrame(write)
    }
    write()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(frame)
      element.style.removeProperty('--scroll')
    }
  }, [limit, reduced])

  return ref
}
