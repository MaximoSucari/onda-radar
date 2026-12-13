import { useEffect, useState } from 'react'

export function useLocal<T>(key: string, initial: T, storageKey = 'onda-v1:') {
  const [val, set] = useState<T>(() => {
    try {
      return JSON.parse(localStorage.getItem(storageKey + key) || 'null') ?? initial
    } catch {
      return initial
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem(storageKey + key, JSON.stringify(val))
    } catch {
      document.body.dataset.storage = 'error'
    }
  }, [val, key, storageKey])
  return [val, set] as const
}
