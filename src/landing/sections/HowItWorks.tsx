/** One sentence, followed through six stages. */
import { useEffect, useState } from 'react'
import copy from '../copy'
import { DEMO_JSON } from '../demo'
import { useInView, useReducedMotion } from '../motion'
import { Section, Wave } from '../parts'
import { DigitalParchi } from './Story'

const STAGE_MS = 3600

/** What the sentence looks like after each stage. */
function Output({ step }: { step: number }) {
  const { how, showcase } = copy
  switch (step) {
    case 0:
      return (
        <>
          <p className="mono-label">{how.heard}</p>
          <div className="big-wave">
            <Wave bars={40} />
          </div>
          <p className="quote">“{showcase.sentence}”</p>
        </>
      )
    case 1:
      return (
        <>
          <p className="mono-label">{how.transcript}</p>
          <p className="typed">{showcase.sentence}</p>
        </>
      )
    case 2:
      return (
        <>
          <p className="mono-label">{how.parsed}</p>
          <pre className="code">{DEMO_JSON}</pre>
        </>
      )
    case 3:
      return (
        <>
          <p className="mono-label">{how.matched}</p>
          <ul className="rows">
            {how.matches.map((match, index) => (
              <li key={match.phrase} className={index === 2 ? 'warn' : 'ok'}>
                <code>{match.phrase}</code>
                <span>{match.result}</span>
              </li>
            ))}
          </ul>
        </>
      )
    case 4:
      return (
        <>
          <p className="mono-label">{how.checks}</p>
          <ul className="rows">
            {how.checkRows.map((row) => (
              <li key={row.item} className={row.ok ? 'ok' : 'warn'}>
                <code>{row.item}</code>
                <span>{row.verdict}</span>
              </li>
            ))}
          </ul>
        </>
      )
    default:
      return (
        <>
          <p className="mono-label">{how.result}</p>
          <DigitalParchi />
        </>
      )
  }
}

export function HowItWorks() {
  const { how } = copy
  const [step, setStep] = useState(0)
  const reduced = useReducedMotion()
  /** Null until the viewer chooses. Until then it plays, unless motion is reduced. */
  const [chosen, setChosen] = useState<boolean | null>(null)
  const playing = chosen ?? !reduced
  const [ref, inView] = useInView<HTMLDivElement>()

  useEffect(() => {
    if (!playing || !inView) return
    const timer = setTimeout(() => setStep((step + 1) % how.steps.length), STAGE_MS)
    return () => clearTimeout(timer)
  }, [playing, inView, step, how.steps.length])

  return (
    <Section id="how" {...how}>
      <div className="pipeline" ref={ref}>
        <ol className="pipeline-steps" aria-label={how.stepsLabel}>
          {how.steps.map((item, index) => (
            <li key={item.title} className={index < step ? 'done' : ''}>
              <button
                type="button"
                aria-current={index === step ? 'step' : undefined}
                onClick={() => {
                  setStep(index)
                  setChosen(false)
                }}
              >
                <span className="pipeline-number">{index + 1}</span>
                <span className="pipeline-text">
                  <strong>{item.title}</strong>
                  <code>{item.tech}</code>
                  <span className="pipeline-body">{item.body}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
        <div className="terminal pipeline-output">
          <div className="terminal-bar">
            <span>
              {step + 1} / {how.steps.length}
            </span>
            <button type="button" onClick={() => setChosen(!playing)}>
              {playing ? how.pause : how.play}
            </button>
          </div>
          <div className="terminal-body fade" key={step}>
            <Output step={step} />
          </div>
          <p className="note">{how.disclaimer}</p>
        </div>
      </div>
    </Section>
  )
}
