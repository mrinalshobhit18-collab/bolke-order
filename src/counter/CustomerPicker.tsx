/** Finds a regular, so that their number is not typed again. It never picks. */
import { nameKey, searchCustomers } from '../customers/match'
import type { Customer } from '../customers/types'
import { formatChoices, formatDate, t } from '../i18n'

const RECENT_COUNT = 5

const lastDigits = (customer: Customer) =>
  t('customer.lastDigits', { digits: customer.phone.slice(-4) })

/** The groups of results that share a name, which the owner must choose between. */
function namesakes(results: readonly Customer[]): Customer[][] {
  const groups = new Map<string, Customer[]>()
  for (const customer of results) {
    const key = nameKey(customer.name)
    groups.set(key, [...(groups.get(key) ?? []), customer])
  }
  return [...groups.values()].filter((group) => group.length > 1)
}

interface Props {
  /** The most recently used first. */
  customers: readonly Customer[]
  query: string
  recent: boolean
  onQuery: (query: string) => void
  onRecent: (show: boolean) => void
  onPick: (customer: Customer) => void
}

export function CustomerPicker({ customers, query, recent, onQuery, onRecent, onPick }: Props) {
  const typed = query.trim() !== ''
  const results = typed
    ? searchCustomers(customers, query)
    : recent
      ? customers.slice(0, RECENT_COUNT)
      : []

  return (
    <div className="customer-fields">
      <label className="customer-search">
        {t('customer.search')}
        <input
          type="text"
          autoComplete="off"
          value={query}
          onChange={(event) => onQuery(event.target.value)}
        />
      </label>
      <button type="button" aria-pressed={recent} onClick={() => onRecent(!recent)}>
        {recent ? t('customer.hideRecent') : t('customer.recent')}
      </button>
      {typed && results.length === 0 && <p className="hint">{t('customer.noneFound')}</p>}
      {results.length > 0 && (
        <div className="customer-results">
          {namesakes(results).map((group) => (
            <p key={group[0]!.phone} className="customer-question" role="status">
              {t('customer.which', {
                name: group[0]!.name,
                options: formatChoices(group.map((item) => item.pehchaan ?? lastDigits(item))),
              })}
            </p>
          ))}
          {results.map((customer) => (
            <button
              key={customer.phone}
              type="button"
              className="customer-result"
              onClick={() => onPick(customer)}
            >
              <strong>{customer.name}</strong>
              {customer.pehchaan !== null && <span>{customer.pehchaan}</span>}
              <span>{lastDigits(customer)}</span>
              <small>
                {t('customer.lastUsed', { date: formatDate(new Date(customer.lastUsed)) })}
              </small>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
