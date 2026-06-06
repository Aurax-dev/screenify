import { useState } from 'react'
import { TopBar } from './components/TopBar'
import { FilterPanel } from './components/FilterPanel'
import { CandidateCard } from './components/CandidateCard'
import { SavesPanel } from './components/SavesPanel'
import { useSearch } from './hooks/useSearch'
import { useSaves } from './hooks/useSaves'
import { api } from './lib/api'

export default function App() {
  const {
    filters, results, loading, error, hasSearched,
    addFilter, updateFilter, removeFilter, clearFilters, loadFromSnapshot,
  } = useSearch()

  const { saves, saveSession, deleteSave, loadSave } = useSaves()
  const [activeSaveId, setActiveSaveId] = useState(null)

  const handleSave = async (opts) => {
    const saved = await saveSession({ ...opts, saveId: opts.saveId || activeSaveId })
    setActiveSaveId(saved.id)
  }

  const handleLoadSave = async (id) => {
    const save = await loadSave(id)
    loadFromSnapshot(save.filters_snapshot)
    setActiveSaveId(id)
  }

  const handleDeleteSave = async (id) => {
    await deleteSave(id)
    if (activeSaveId === id) setActiveSaveId(null)
  }

  return (
    <div style={styles.root}>
      {/* Top bar spans full width */}
      <div style={styles.topBarWrapper}>
        <TopBar resultCount={results.length} loading={loading} />
      </div>

      {/* Three-column layout */}
      <div style={styles.columns}>
        <FilterPanel
          filters={filters}
          onAdd={addFilter}
          onUpdate={updateFilter}
          onRemove={removeFilter}
          onClear={clearFilters}
          loading={loading}
        />

        {/* Main results area */}
        <main style={styles.main}>
          {!hasSearched && !loading && (
            <EmptyState onAddFilter={addFilter} />
          )}

          {hasSearched && results.length === 0 && !loading && (
            <div style={styles.noResults}>
              No candidates matched your filters. Try adjusting weights or broadening terms.
            </div>
          )}

          {error && (
            <div style={styles.errorBanner}>
              ⚠ Search error: {error}
            </div>
          )}

          {results.length > 0 && (
            <div style={styles.results}>
              <div style={styles.resultsHeader}>
                <span style={styles.resultsCount}>
                  {results.length} candidate{results.length !== 1 ? 's' : ''} ranked
                </span>
                {filters.filter(f => f.enabled).length > 0 && (
                  <span style={styles.filtersActive}>
                    {filters.filter(f => f.enabled).length} filter{filters.filter(f => f.enabled).length !== 1 ? 's' : ''} active
                  </span>
                )}
              </div>
              <div style={styles.cardList}>
                {results.map((c, i) => (
                  <CandidateCard key={c.candidate_id} candidate={c} rank={i + 1} />
                ))}
              </div>
            </div>
          )}
        </main>

        <SavesPanel
          saves={saves}
          onSave={handleSave}
          onLoad={handleLoadSave}
          onDelete={handleDeleteSave}
          currentFilters={filters}
          currentResults={results}
          activeSaveId={activeSaveId}
        />
      </div>
    </div>
  )
}

function EmptyState({ onAddFilter }) {
  const suggestions = ['Python', 'IoT experience', 'Prior work experience', 'ESP32']
  return (
    <div style={styles.emptyState}>
      <div style={styles.emptyIcon}>⌕</div>
      <div style={styles.emptyTitle}>Add a filter to start screening</div>
      <div style={styles.emptyBody}>
        Type a skill, technology, or requirement in the filter panel, or try one of these:
      </div>
      <div style={styles.emptySuggestions}>
        {suggestions.map(s => (
          <button key={s} style={styles.emptySuggBtn} onClick={() => onAddFilter(s)}>
            {s}
          </button>
        ))}
      </div>
      <div style={styles.emptyTip}>
        Tip: Use the weight slider to make certain filters more or less important.<br />
        All rankings are soft — no candidate is fully excluded.
      </div>
    </div>
  )
}

const styles = {
  root: {
    display: 'flex',
    flexDirection: 'column',
    height: '100vh',
    overflow: 'hidden',
    background: 'var(--bg-base)',
  },
  topBarWrapper: {
    flexShrink: 0,
  },
  columns: {
    display: 'flex',
    flex: 1,
    overflow: 'hidden',
  },
  main: {
    flex: 1,
    overflowY: 'auto',
    padding: '16px',
    display: 'flex',
    flexDirection: 'column',
  },
  results: {
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
  },
  resultsHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    marginBottom: 4,
  },
  resultsCount: {
    fontFamily: 'var(--font-mono)',
    fontSize: '0.75rem',
    color: 'var(--text-secondary)',
  },
  filtersActive: {
    fontFamily: 'var(--font-mono)',
    fontSize: '0.7rem',
    color: 'var(--text-muted)',
    padding: '2px 7px',
    borderRadius: 20,
    border: '1px solid var(--border)',
  },
  cardList: {
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
  },
  noResults: {
    padding: '40px 20px',
    textAlign: 'center',
    color: 'var(--text-muted)',
    fontSize: '0.85rem',
  },
  errorBanner: {
    padding: '10px 14px',
    background: 'var(--red-dim)',
    border: '1px solid rgba(240,80,80,0.3)',
    borderRadius: 'var(--radius)',
    color: 'var(--red)',
    fontSize: '0.8rem',
    marginBottom: 12,
  },
  emptyState: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 40,
    gap: 12,
    textAlign: 'center',
  },
  emptyIcon: {
    fontSize: '3rem',
    color: 'var(--text-muted)',
    lineHeight: 1,
  },
  emptyTitle: {
    fontWeight: 600,
    fontSize: '1rem',
    color: 'var(--text-secondary)',
  },
  emptyBody: {
    fontSize: '0.82rem',
    color: 'var(--text-muted)',
    maxWidth: 380,
  },
  emptySuggestions: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 6,
    justifyContent: 'center',
    marginTop: 4,
  },
  emptySuggBtn: {
    padding: '5px 12px',
    borderRadius: 20,
    border: '1px solid var(--accent-border)',
    background: 'var(--accent-dim)',
    color: 'var(--accent)',
    fontSize: '0.78rem',
    cursor: 'pointer',
    transition: 'all 0.15s',
  },
  emptyTip: {
    fontSize: '0.72rem',
    color: 'var(--text-muted)',
    lineHeight: 1.7,
    maxWidth: 400,
    marginTop: 8,
    padding: '10px 16px',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius)',
    background: 'var(--bg-elevated)',
    fontFamily: 'var(--font-mono)',
  },
}
