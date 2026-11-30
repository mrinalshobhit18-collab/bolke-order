/** The real app, running in a frame. It is the same page as /app, not a copy. */
import { useState } from 'react'
import { APP_PATH } from '../../routes'
import copy from '../copy'
import { useInView } from '../motion'
import { Phone, Reveal, Section } from '../parts'

type View = 'phone' | 'desktop'

function LiveApp() {
  const { showcase } = copy
  const [view, setView] = useState<View>('phone')
  const [ref, near] = useInView<HTMLDivElement>('400px')
  // Once loaded it stays loaded, so that a parchi in it is not thrown away.
  const [loaded, setLoaded] = useState(false)
  if (near && !loaded) setLoaded(true)

  // One frame for both sizes: switching never reloads the app inside it.
  const frame = loaded ? (
    <iframe src={APP_PATH} title={showcase.frameTitle} allow="microphone; clipboard-write" />
  ) : (
    <p className="frame-wait">{showcase.loading}</p>
  )

  return (
    <div className="live" ref={ref}>
      <div className="live-bar">
        <div className="segmented" role="group" aria-label={showcase.viewLabel}>
          {(['phone', 'desktop'] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={view === option}
              onClick={() => setView(option)}
            >
              {showcase[option]}
            </button>
          ))}
        </div>
        <a className="btn btn-lime btn-small" href={APP_PATH}>
          {showcase.open}
          <span aria-hidden="true">↗</span>
        </a>
      </div>
      <Phone className={`live-device ${view}`}>{frame}</Phone>
    </div>
  )
}

function Sentence() {
  const { showcase } = copy
  const [copied, setCopied] = useState(false)

  return (
    <div className="try-sentence">
      <p className="mono-label">{showcase.tryTitle}</p>
      <blockquote>{showcase.sentence}</blockquote>
      <button
        type="button"
        className="btn btn-ghost btn-small"
        onClick={() =>
          // Without clipboard access the sentence can still be selected.
          void navigator.clipboard?.writeText(showcase.sentence).then(
            () => setCopied(true),
            () => {},
          )
        }
      >
        {copied ? showcase.copied : showcase.copy}
      </button>
    </div>
  )
}

export function Showcase() {
  const { showcase } = copy
  return (
    <Section id="product" tone="spot" {...showcase}>
      <div className="showcase">
        <LiveApp />
        <div className="showcase-side">
          <Reveal>
            <Sentence />
            <p className="note">{showcase.note}</p>
          </Reveal>
          <Reveal delay={100}>
            <h3 className="mono-label">{showcase.featuresTitle}</h3>
            <ol className="callouts">
              {showcase.features.map((feature) => (
                <li key={feature.title}>
                  <strong>{feature.title}</strong>
                  <span>{feature.body}</span>
                </li>
              ))}
            </ol>
          </Reveal>
        </div>
      </div>
    </Section>
  )
}
