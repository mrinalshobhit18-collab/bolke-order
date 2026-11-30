import { Shelves } from '../art/Shelves'
import { Shopkeeper } from '../art/Shopkeeper'
import copy from '../copy'
import { DEMO_TOTAL } from '../demo'
import { useParallax } from '../motion'
import { Phone, Screen, TryButton, Wave } from '../parts'

export function Hero() {
  const ref = useParallax<HTMLElement>()
  const { hero, common } = copy

  return (
    <section className="hero" ref={ref} aria-labelledby="hero-title">
      <div className="wrap hero-grid">
        <div className="hero-copy">
          <p className="eyebrow">{hero.eyebrow}</p>
          <h1 id="hero-title">
            <span>{hero.titleA}</span> <span>{hero.titleB}</span>{' '}
            <span className="lime">{hero.titleC}</span>
          </h1>
          <p className="lede">{hero.lede}</p>
          <div className="buttons">
            <TryButton />
            <a className="btn btn-ghost" href="#how">
              {common.howCta}
            </a>
          </div>
          <ul className="facts">
            {hero.facts.map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
          </ul>
          <p className="fine">{hero.fine}</p>
        </div>

        <div className="stage">
          <Shelves className="stage-shelves" />
          <Shopkeeper pose="welcome" title={common.shopkeeperAlt} className="stage-keeper" />
          <div className="stage-counter" aria-hidden="true" />
          <figure className="stage-phone">
            <Phone>
              <Screen name="app-list" alt={hero.screenAlt} eager />
            </Phone>
            <figcaption>{hero.screenCaption}</figcaption>
          </figure>
          <div className="float bubble bubble-1" aria-hidden="true">
            {hero.bubbles[0]}
          </div>
          <div className="float bubble bubble-2" aria-hidden="true">
            {hero.bubbles[1]}
          </div>
          <div className="float bubble bubble-3" aria-hidden="true">
            {hero.bubbles[2]}
          </div>
          <div className="float listening" aria-hidden="true">
            <Wave />
            <span>{hero.listening}</span>
          </div>
          <div className="float total-chip" aria-hidden="true">
            <small>{hero.totalChip}</small>
            <strong>₹{DEMO_TOTAL}</strong>
          </div>
        </div>
      </div>
    </section>
  )
}
