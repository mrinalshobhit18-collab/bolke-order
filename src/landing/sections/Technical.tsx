/** Capabilities, stack, architecture, privacy and engineering. */
import { Icon, Logo } from '../art/Icon'
import type { LogoName } from '../art/logos'
import copy from '../copy'
import { Reveal, Section } from '../parts'

type Status = keyof typeof copy.common.status

export function Capabilities() {
  const { capabilities, common } = copy
  return (
    <Section id="capabilities" tone="alt" {...capabilities}>
      <ul className="cards">
        {capabilities.items.map((item, index) => (
          <li key={item.title}>
            <Reveal className="tile" delay={(index % 4) * 70}>
              <div className="tile-head">
                <Icon name={item.icon} />
                <span className={`badge ${item.status}`}>
                  {common.status[item.status as Status]}
                </span>
              </div>
              <h3>{item.title}</h3>
              <p>{item.body}</p>
            </Reveal>
          </li>
        ))}
      </ul>
      <Reveal className="not-yet">
        <h3>
          <span className="badge planned">{common.status.planned}</span>
          {capabilities.nextTitle}
        </h3>
        <ul className="chips">
          {capabilities.next.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </Reveal>
    </Section>
  )
}

type Tech = keyof typeof copy.stack.tech

/** A tool with no logo here is shown by its name alone. No mark is made up. */
const STACK: ReadonlyArray<{
  group: keyof typeof copy.stack.groups
  tools: ReadonlyArray<{ id: Tech; logo?: LogoName }>
}> = [
  {
    group: 'frontend',
    tools: [
      { id: 'react', logo: 'react' },
      { id: 'vite', logo: 'vite' },
      { id: 'typescript', logo: 'typescript' },
      { id: 'css', logo: 'css' },
    ],
  },
  {
    group: 'backend',
    tools: [
      { id: 'hono', logo: 'hono' },
      { id: 'vercel', logo: 'vercel' },
      { id: 'docker', logo: 'docker' },
      { id: 'compose', logo: 'docker' },
    ],
  },
  { group: 'ai', tools: [{ id: 'sarvam' }, { id: 'groq' }, { id: 'gemini', logo: 'gemini' }] },
  {
    group: 'storage',
    tools: [{ id: 'indexeddb' }, { id: 'dexie' }, { id: 'vitest', logo: 'vitest' }],
  },
]

export function TechStack() {
  const { stack } = copy
  return (
    <Section id="stack" {...stack}>
      <Reveal className="terminal dashboard">
        <div className="terminal-bar">
          <span>{stack.panel}</span>
          <span className="dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        </div>
        <div className="dashboard-grid">
          {STACK.map(({ group, tools }) => (
            <div key={group} className="dashboard-col">
              {/* The testing tool sits in the last column, below storage. */}
              <h3 className="mono-label">{stack.groups[group]}</h3>
              <ul>
                {tools.map(({ id, logo }) => (
                  <li key={id}>
                    {logo ? <Logo name={logo} /> : <span className="logo-none" aria-hidden="true" />}
                    <div>
                      <strong>{stack.tech[id].name}</strong>
                      <span>{stack.tech[id].role}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <p className="note">{stack.marks}</p>
      </Reveal>
    </Section>
  )
}

export function Architecture() {
  const { architecture } = copy
  return (
    <Section id="architecture" tone="alt" {...architecture}>
      <p className="legend">
        <span className="legend-device">{architecture.legendDevice}</span>
        <span className="legend-network">{architecture.legendNetwork}</span>
      </p>
      <Reveal className="arch">
        <ol className="arch-flow" aria-label={architecture.flowLabel}>
          {architecture.nodes.map((node, index) => (
            <li
              key={node.title}
              className={node.network ? 'network' : 'device'}
              style={{ animationDelay: `${index * 0.35}s` }}
            >
              <strong>{node.title}</strong>
              <span>{node.detail}</span>
              <span className="sr-only">
                {node.network ? architecture.legendNetwork : architecture.legendDevice}
              </span>
            </li>
          ))}
        </ol>
        <div className="arch-store">
          <h3>{architecture.storeTitle}</h3>
          <p className="mono-label">{architecture.storeLede}</p>
          <ul>
            {architecture.store.map((item) => (
              <li key={item.title} className={item.memory ? 'memory' : ''}>
                <strong>{item.title}</strong>
                <span>{item.body}</span>
              </li>
            ))}
          </ul>
        </div>
      </Reveal>
      <p className="note">{architecture.note}</p>
    </Section>
  )
}

export function Privacy() {
  const { privacy } = copy
  return (
    <Section id="privacy" {...privacy}>
      <div className="privacy">
        <Reveal className="privacy-device">
          <div className="vault">
            <Icon name="database" />
            <strong>{privacy.deviceLabel}</strong>
          </div>
          <h3>{privacy.localTitle}</h3>
          <ul className="ticks">
            {privacy.local.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </Reveal>
        <div className="boundary">
          <span>{privacy.boundary}</span>
        </div>
        <Reveal className="privacy-network" delay={120}>
          <h3>{privacy.leavesTitle}</h3>
          <ul>
            {privacy.leaves.map((item) => (
              <li key={item.what}>
                <strong>{item.what}</strong>
                <span>→ {item.where}</span>
              </li>
            ))}
          </ul>
        </Reveal>
      </div>
      <ul className="privacy-notes">
        {privacy.notes.map((note) => (
          <li key={note}>{note}</li>
        ))}
      </ul>
    </Section>
  )
}

export function Engineering() {
  const { engineering } = copy
  return (
    <Section id="engineering" tone="alt" {...engineering}>
      <div className="engineering">
        <Reveal className="metric">
          <strong>{engineering.count}</strong>
          <span>{engineering.countLabel}</span>
          <p>{engineering.countNote}</p>
          <div className="terminal">
            <div className="terminal-bar">
              <span>{engineering.terminalTitle}</span>
            </div>
            <pre className="code">{engineering.terminal.map((line) => `$ ${line}`).join('\n')}</pre>
          </div>
        </Reveal>
        <ul className="principles">
          {engineering.items.map((item, index) => (
            <li key={item.title}>
              <Reveal className="tile" delay={(index % 2) * 90}>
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
