/** The problem, then the three-stage answer to it. */
import { useState, type CSSProperties } from 'react'
import { Shopkeeper } from '../art/Shopkeeper'
import copy from '../copy'
import { DEMO_LINES, DEMO_TOTAL } from '../demo'
import { Phone, Reveal, Screen, Section } from '../parts'

export function DigitalParchi() {
  const { parchi } = copy.how
  return (
    <div className="parchi">
      <strong className="parchi-shop">{parchi.shop}</strong>
      <ol>
        {DEMO_LINES.map((line, index) => (
          <li key={line.productId}>
            <span>{parchi.lines[index]}</span>
            <span>₹{line.rupees}</span>
          </li>
        ))}
      </ol>
      <p className="parchi-total">
        <span>{parchi.total}</span>
        <span>₹{DEMO_TOTAL}</span>
      </p>
      <small>{parchi.footer}</small>
    </div>
  )
}

/** A range input drives the wipe, so it works by touch, mouse and keyboard. */
function Compare() {
  const { problem } = copy
  const [split, setSplit] = useState(55)

  return (
    <div className="compare" style={{ '--split': `${split}%` } as CSSProperties}>
      <div className="compare-view">
        <div className="compare-pane compare-after">
          <span className="compare-tag">{problem.after}</span>
          <DigitalParchi />
        </div>
        <div className="compare-pane compare-before">
          <span className="compare-tag">{problem.before}</span>
          <div className="slip">
            <strong>{problem.slipTitle}</strong>
            {problem.slipLines.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
        </div>
        <div className="compare-line" aria-hidden="true" />
      </div>
      <input
        type="range"
        min={0}
        max={100}
        value={split}
        aria-label={problem.compareLabel}
        onChange={(event) => setSplit(Number(event.target.value))}
      />
      <p className="compare-hint">{problem.compareLabel}</p>
    </div>
  )
}

export function Problem() {
  const { problem, common } = copy
  return (
    <Section id="problem" {...problem}>
      <div className="problem-grid">
        <Reveal className="problem-art">
          <Shopkeeper pose="worried" title={common.shopkeeperAlt} />
          {problem.slips.map((slip, index) => (
            <span key={slip} className={`float paper paper-${index + 1}`} aria-hidden="true">
              {slip}
            </span>
          ))}
        </Reveal>
        <ul className="pains">
          {problem.pains.map((pain, index) => (
            <li key={pain.title}>
              <Reveal delay={index * 60}>
                <h3>{pain.title}</h3>
                <p>{pain.body}</p>
              </Reveal>
            </li>
          ))}
        </ul>
      </div>
      <Reveal>
        <Compare />
      </Reveal>
    </Section>
  )
}

export function Solution() {
  const { solution } = copy
  const [active, setActive] = useState(0)
  const stage = solution.stages[active]!

  return (
    <Section id="solution" tone="alt" {...solution}>
      <div className="flow">
        <ol className="flow-steps" aria-label={solution.stagesLabel}>
          {solution.stages.map((item, index) => (
            <li key={item.key}>
              <button
                type="button"
                aria-pressed={index === active}
                onClick={() => setActive(index)}
              >
                <span className="flow-key">
                  {index + 1} · {item.key}
                </span>
                <strong>{item.title}</strong>
                <span>{item.body}</span>
              </button>
            </li>
          ))}
        </ol>
        <figure className="flow-view">
          <Phone className="phone-small">
            {/* Keyed, so that each change fades in. */}
            <div className="fade" key={stage.image}>
              <Screen name={stage.image} alt={stage.alt} />
            </div>
          </Phone>
          <figcaption>{stage.caption}</figcaption>
        </figure>
      </div>
    </Section>
  )
}
