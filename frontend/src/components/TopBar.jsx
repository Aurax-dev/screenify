import { useState, useEffect, useRef } from 'react'
import { RefreshCw, AlertCircle, DownloadCloud } from 'lucide-react'
import { api } from '../lib/api'

export function TopBar({ resultCount, loading }) {
  const [stats, setStats] = useState(null)
  const [ingestStatus, setIngestStatus] = useState(null)
  const pollRef = useRef(null)

  const refreshStats = () => api.getStats().then(setStats).catch(() => {})

  useEffect(() => {
    refreshStats()
    api.getIngestStatus().then(setIngestStatus).catch(() => {})
    return () => clearInterval(pollRef.current)
  }, [])

  const startPolling = () => {
    clearInterval(pollRef.current)
    pollRef.current = setInterval(async () => {
      const status = await api.getIngestStatus().catch(() => null)
      if (!status) return
      setIngestStatus(status)
      if (!status.running) {
        clearInterval(pollRef.current)
        refreshStats()
      }
    }, 3000)
  }

  const handleIngest = async () => {
    try {
      const res = await api.triggerIngest(false)
      setIngestStatus({ running: true, message: res.message || 'Started…' })
      startPolling()
    } catch (e) {
      setIngestStatus({ running: false, message: `Failed to start: ${e.message}` })
    }
  }

  const ingesting = ingestStatus?.running

  return (
    <header style={styles.bar}>
      {/* Brand */}
      <div style={styles.brand}>
        <div style={styles.brandMark}>TN</div>
        <div style={styles.brandText}>
          <span style={styles.brandMain}>CV Screener</span>
          <span style={styles.brandSub}>ThingsNode Internship</span>
        </div>
      </div>

      {/* Stats */}
      {stats && (
        <div style={styles.statsRow}>
          <StatPill label="Total" value={stats.total_candidates} />
          <StatPill label="Indexed" value={stats.indexed_candidates} accent />
          {resultCount > 0 && <StatPill label="Showing" value={resultCount} highlight />}
        </div>
      )}

      {/* Loading indicator */}
      <div style={styles.right}>
        {loading && (
          <div style={styles.loadingPill}>
            <RefreshCw size={11} style={{ animation: 'spin 0.8s linear infinite' }} />
            <span>Searching…</span>
            <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>
          </div>
        )}

        {ingestStatus?.message && (
          <div style={ingesting ? styles.ingestPillRunning : styles.ingestPillDone}>
            {ingesting && <RefreshCw size={11} style={{ animation: 'spin 0.8s linear infinite' }} />}
            <span>{ingestStatus.message}</span>
          </div>
        )}

        {stats && stats.indexed_candidates === 0 && !ingesting && (
          <div style={styles.warnPill}>
            <AlertCircle size={11} />
            <span>No candidates indexed</span>
          </div>
        )}

        <button
          style={{ ...styles.ingestBtn, ...(ingesting ? styles.ingestBtnDisabled : {}) }}
          onClick={handleIngest}
          disabled={ingesting}
          title="Pull form responses + CVs from Google Sheets/Drive and (re)build the search index"
        >
          <DownloadCloud size={12} style={ingesting ? { animation: 'spin 1.2s linear infinite' } : undefined} />
          <span>{ingesting ? 'Syncing from Drive…' : 'Sync from Drive'}</span>
        </button>
      </div>
    </header>
  )
}

function StatPill({ label, value, accent, highlight }) {
  return (
    <div style={{
      ...styles.statPill,
      ...(accent ? styles.statPillAccent : {}),
      ...(highlight ? styles.statPillHighlight : {}),
    }}>
      <span style={styles.statVal}>{value}</span>
      <span style={styles.statLabel}>{label}</span>
    </div>
  )
}

const styles = {
  bar: {
    height: 48,
    background: 'var(--bg-surface)',
    borderBottom: '1px solid var(--border)',
    display: 'flex',
    alignItems: 'center',
    gap: 20,
    padding: '0 16px',
    flexShrink: 0,
    position: 'sticky',
    top: 0,
    zIndex: 20,
  },
  brand: {
    display: 'flex',
    alignItems: 'center',
    gap: 9,
    flexShrink: 0,
  },
  brandMark: {
    width: 28,
    height: 28,
    borderRadius: 6,
    background: 'var(--accent)',
    color: 'var(--bg-base)',
    fontWeight: 700,
    fontSize: '0.75rem',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontFamily: 'var(--font-mono)',
    letterSpacing: '0.05em',
  },
  brandText: {
    display: 'flex',
    flexDirection: 'column',
    gap: 0,
  },
  brandMain: {
    fontWeight: 600,
    fontSize: '0.85rem',
    lineHeight: 1.2,
  },
  brandSub: {
    fontSize: '0.65rem',
    color: 'var(--text-muted)',
    fontFamily: 'var(--font-mono)',
    lineHeight: 1,
  },
  statsRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
  },
  statPill: {
    display: 'flex',
    alignItems: 'center',
    gap: 5,
    padding: '3px 8px',
    borderRadius: 20,
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
  },
  statPillAccent: {
    border: '1px solid var(--accent-border)',
    background: 'var(--accent-dim)',
  },
  statPillHighlight: {
    border: '1px solid rgba(96,176,240,0.3)',
    background: 'var(--blue-dim)',
  },
  statVal: {
    fontFamily: 'var(--font-mono)',
    fontWeight: 600,
    fontSize: '0.78rem',
  },
  statLabel: {
    fontSize: '0.68rem',
    color: 'var(--text-muted)',
  },
  right: {
    marginLeft: 'auto',
    display: 'flex',
    alignItems: 'center',
    gap: 8,
  },
  loadingPill: {
    display: 'flex',
    alignItems: 'center',
    gap: 5,
    padding: '3px 8px',
    borderRadius: 20,
    border: '1px solid var(--border)',
    color: 'var(--text-secondary)',
    fontSize: '0.72rem',
  },
  warnPill: {
    display: 'flex',
    alignItems: 'center',
    gap: 5,
    padding: '3px 10px',
    borderRadius: 20,
    border: '1px solid rgba(240,80,80,0.3)',
    background: 'var(--red-dim)',
    color: 'var(--red)',
    fontSize: '0.72rem',
  },
  ingestPillRunning: {
    display: 'flex',
    alignItems: 'center',
    gap: 5,
    padding: '3px 10px',
    borderRadius: 20,
    border: '1px solid var(--accent-border)',
    background: 'var(--accent-dim)',
    color: 'var(--accent)',
    fontSize: '0.72rem',
  },
  ingestPillDone: {
    display: 'flex',
    alignItems: 'center',
    gap: 5,
    padding: '3px 10px',
    borderRadius: 20,
    border: '1px solid var(--border)',
    color: 'var(--text-secondary)',
    fontSize: '0.72rem',
  },
  ingestBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    padding: '5px 12px',
    borderRadius: 20,
    border: '1px solid var(--accent-border)',
    background: 'var(--accent-dim)',
    color: 'var(--accent)',
    fontSize: '0.74rem',
    fontWeight: 600,
    cursor: 'pointer',
    transition: 'all 0.15s',
  },
  ingestBtnDisabled: {
    opacity: 0.6,
    cursor: 'default',
  },
}
