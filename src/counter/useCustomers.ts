/** The saved customers, read when the Send panel opens and after each write. */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { CustomerRepository } from '../customers/repository'
import type { Customer } from '../customers/types'

export function useCustomers(repository: CustomerRepository, open: boolean) {
  /** null until the first read, so that nothing is offered before it. */
  const [customers, setCustomers] = useState<Customer[] | null>(null)
  const [failed, setFailed] = useState(false)
  /** Only the latest read is used. */
  const reads = useRef(0)

  const reload = useCallback(async () => {
    reads.current += 1
    const mine = reads.current
    try {
      const list = await repository.list()
      if (mine !== reads.current) return
      setCustomers(list)
      setFailed(false)
    } catch {
      if (mine === reads.current) setFailed(true)
    }
  }, [repository])

  useEffect(() => {
    if (open) void reload()
  }, [open, reload])

  return { customers, failed, reload }
}
