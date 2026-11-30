/** Impact, roadmap, the last call to action and the footer. */
import { Logo, Mark } from '../art/Icon'
import { Shelves } from '../art/Shelves'
import { Shopkeeper } from '../art/Shopkeeper'
import copy from '../copy'
import { APP_PATH } from '../../routes'
import { Phone, Reveal, Screen, Section, TryButton } from '../parts'

const REPOSITORY = 'https://github.com/mrinalshobhit18-collab/bolke-order'

export function Impact() {
  const { impact, common } = copy
  return (
    <Section id="impact" {...impact}>
      <div className="impact">
        <Reveal className="impact-art">
          <Shopkeeper pose="happy" title={common.shopkeeperAlt} />
        </Reveal>
        <ul>
          {impact.items.map((item, index) => (
            <li key={item.key}>
              <Reveal className="tile" delay={index * 80}>
                <p className="mono-label">{item.key}</p>
                <h3>{item.title}</h3>
                <p>{item.body}</p>
              </Reveal>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  )
}

export function Roadmap() {
  const { roadmap, common } = copy
  return (
    <Section id="roadmap" tone="alt" {...roadmap}>
      <div className="roadmap">
        <Reveal>
          <h3 className="mono-label">{roadmap.todayTitle}</h3>
          <ul className="today">
            {roadmap.today.map((item) => (
              <li key={item.title}>
                <strong>{item.title}</strong>
                <span>{item.body}</span>
              </li>
            ))}
          </ul>
        </Reveal>
        <Reveal delay={120}>
          <h3 className="mono-label">{roadmap.plannedTitle}</h3>
          <ol className="timeline">
            {roadmap.planned.map((item) => (
              <li key={item}>
                <span className="badge planned">{common.status.planned}</span>
                <strong>{item}</strong>
              </li>
            ))}
          </ol>
          <p className="note">{roadmap.hardening}</p>
        </Reveal>
      </div>
    </Section>
  )
}

export function FinalCta() {
  const { final, hero, common } = copy
  return (
    <section className="final" aria-labelledby="final-title">
      <div className="wrap final-grid">
        <Reveal className="final-copy">
          <h2 id="final-title">{final.title}</h2>
          <p className="lede">{final.lede}</p>
          <TryButton className="btn-large" />
          <p className="fine">{final.note}</p>
        </Reveal>
        <div className="stage stage-final">
          <Shelves className="stage-shelves" />
          <Shopkeeper pose="welcome" title={common.shopkeeperAlt} className="stage-keeper" />
          <div className="stage-counter" aria-hidden="true" />
          <div className="stage-phone">
            <Phone>
              <Screen name="app-parchi" alt={copy.solution.stages[2]!.alt} />
            </Phone>
            <p className="caption">{hero.screenCaption}</p>
          </div>
        </div>
      </div>
    </section>
  )
}

export function Footer() {
  const { footer, common } = copy
  return (
    <footer className="footer">
      <div className="wrap footer-row">
        <span className="brand">
          <Mark />
          {common.brand}
        </span>
        <span>{footer.line}</span>
        <nav>
          <a href={APP_PATH}>{footer.app}</a>
          <a href={REPOSITORY} target="_blank" rel="noopener noreferrer">
            <Logo name="github" />
            {footer.github}
          </a>
          <a href="#top">{footer.top}</a>
        </nav>
      </div>
    </footer>
  )
}
