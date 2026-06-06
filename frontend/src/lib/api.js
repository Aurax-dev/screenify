const BASE = '/api'

async function request(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }))
    throw new Error(err.detail || `HTTP ${res.status}`)
  }
  return res.json()
}

export const api = {
  search: (filters, top_k = 50) =>
    request('POST', '/search', { filters, top_k }),

  getCandidate: (id) => request('GET', `/candidates/${id}`),
  getCvText: (id) => request('GET', `/candidates/${id}/cv-text`),

  getStats: () => request('GET', '/stats'),

  listSaves: () => request('GET', '/saves'),
  getSave: (id) => request('GET', `/saves/${id}`),
  createSave: (data) => request('POST', '/saves', data),
  updateSave: (id, data) => request('PUT', `/saves/${id}`, data),
  deleteSave: (id) => request('DELETE', `/saves/${id}`),

  triggerIngest: (reindex = false) =>
    request('POST', `/ingest/trigger?reindex=${reindex}`),
  getIngestStatus: () => request('GET', '/ingest/status'),
}
