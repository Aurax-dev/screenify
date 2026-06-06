import { useState, useCallback, useRef, useEffect } from 'react'
import { api } from '../lib/api'

const DEFAULT_FILTERS = []

export function useSearch() {
  const [filters, setFilters] = useState(DEFAULT_FILTERS)
  const [results, setResults] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [hasSearched, setHasSearched] = useState(false)
  const debounceRef = useRef(null)

  const runSearch = useCallback(async (currentFilters) => {
    const active = currentFilters.filter(f => f.enabled && f.term.trim())
    setLoading(true)
    setError(null)
    try {
      const res = await api.search(active.length > 0 ? currentFilters : [])
      setResults(res.results)
      setHasSearched(true)
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [])

  // Debounced search on filter changes
  const triggerSearch = useCallback((newFilters) => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      runSearch(newFilters)
    }, 400)
  }, [runSearch])

  const addFilter = useCallback((term = '') => {
    setFilters(prev => {
      const next = [...prev, { term, weight: 1.0, enabled: true, id: Date.now() }]
      triggerSearch(next)
      return next
    })
  }, [triggerSearch])

  const updateFilter = useCallback((id, updates) => {
    setFilters(prev => {
      const next = prev.map(f => f.id === id ? { ...f, ...updates } : f)
      triggerSearch(next)
      return next
    })
  }, [triggerSearch])

  const removeFilter = useCallback((id) => {
    setFilters(prev => {
      const next = prev.filter(f => f.id !== id)
      triggerSearch(next)
      return next
    })
  }, [triggerSearch])

  const clearFilters = useCallback(() => {
    setFilters([])
    setResults([])
    setHasSearched(false)
  }, [])

  const loadFromSnapshot = useCallback((filtersSnapshot) => {
    const loaded = filtersSnapshot.map((f, i) => ({ ...f, id: Date.now() + i }))
    setFilters(loaded)
    runSearch(loaded)
  }, [runSearch])

  return {
    filters, results, loading, error, hasSearched,
    addFilter, updateFilter, removeFilter, clearFilters, loadFromSnapshot,
    runSearch: () => runSearch(filters),
  }
}
