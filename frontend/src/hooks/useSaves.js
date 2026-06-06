import { useState, useCallback, useEffect } from 'react'
import { api } from '../lib/api'

export function useSaves() {
  const [saves, setSaves] = useState([])
  const [loadingSaves, setLoadingSaves] = useState(false)

  const fetchSaves = useCallback(async () => {
    setLoadingSaves(true)
    try {
      const list = await api.listSaves()
      setSaves(list)
    } catch (e) {
      console.error('Failed to load saves:', e)
    } finally {
      setLoadingSaves(false)
    }
  }, [])

  useEffect(() => { fetchSaves() }, [fetchSaves])

  const saveSession = useCallback(async ({ name, description, filters, results, saveId = null }) => {
    const scoreMap = {}
    const tagMap = {}
    results.forEach(r => {
      scoreMap[r.candidate_id] = r.total_score
      tagMap[r.candidate_id] = r.matched_tags.map(t => t.filter)
    })

    const payload = {
      name,
      description,
      filters_snapshot: filters.map(({ term, weight, enabled }) => ({ term, weight, enabled })),
      candidate_ids_ordered: results.map(r => r.candidate_id),
      score_map: scoreMap,
      tag_map: tagMap,
    }

    let saved
    if (saveId) {
      saved = await api.updateSave(saveId, payload)
    } else {
      saved = await api.createSave(payload)
    }
    await fetchSaves()
    return saved
  }, [fetchSaves])

  const deleteSave = useCallback(async (id) => {
    await api.deleteSave(id)
    setSaves(prev => prev.filter(s => s.id !== id))
  }, [])

  const loadSave = useCallback(async (id) => {
    return api.getSave(id)
  }, [])

  return { saves, loadingSaves, saveSession, deleteSave, loadSave, fetchSaves }
}
