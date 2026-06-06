import { useState } from 'react'
import { Plus, X, ChevronDown, ChevronUp, Sliders, RotateCcw, Search } from 'lucide-react'

const QUICK_FILTERS = [
  'Python', 'React', 'IoT experience', 'Embedded systems',
  'Docker', 'Machine learning', 'Prior work experience',
  'ESP32 / Arduino', 'Full-stack development', 'Cloud / AWS',
  'Computer vision', 'Node.js', 'Robotics',
]

const ROLE_FILTERS = [
  'Software Development Intern',
  'Embedded System Intern',
]

export function FilterPanel({ filters, onAdd, onUpdate, onRemove, onClear, loading }) {
  const [newTerm, setNewTerm] = useState('')
  const [showQuick, setShowQuick] = useState(true)

  const handleAddCustom = () => {
    const term = newTerm.trim()
    if (!term) return
    onAdd(term)
    setNewTerm('')
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') handleAddCustom()
  }

  return (
    <aside style={styles.panel}>
      {/* Header */}
      <div style={styles.header}>
        <div style={styles.headerTitle}>
          <Sliders size={14} color="var(--accent)" />
          <span style={styles.headerText}>Filters</span>
          {filters.length > 0 && (
            <span style={styles.badge}>{filters.filter(f => f.enabled).length}</span>
          )}
        </div>
        {filters.length > 0 && (
          <button style={styles.clearBtn} onClick={onClear}>
            <RotateCcw size={11} />
            Reset
          </button>
        )}
      </div>

      {/* Custom filter input */}
      <div style={styles.inputRow}>
        <div style={styles.inputWrap}>
          <Search size={12} color="var(--text-muted)" style={{ flexShrink: 0 }} />
          <input
            style={styles.input}
            placeholder="Add filter term…"
            value={newTerm}
            onChange={e => setNewTerm(e.target.value)}
            onKeyDown={handleKeyDown}
          />
        </div>
        <button
          style={{ ...styles.addBtn, ...(newTerm.trim() ? styles.addBtnActive : {}) }}
          onClick={handleAddCustom}
          disabled={!newTerm.trim()}
        >
          <Plus size={14} />
        </button>
      </div>

      {/* Active filters */}
      {filters.length > 0 && (
        <div style={styles.section}>
          <div style={styles.sectionLabel}>ACTIVE</div>
          <div style={styles.filterList}>
            {filters.map(f => (
              <FilterRow
                key={f.id}
                filter={f}
                onUpdate={updates => onUpdate(f.id, updates)}
                onRemove={() => onRemove(f.id)}
              />
            ))}
          </div>
        </div>
      )}

      {/* Quick add */}
      <div style={styles.section}>
        <button
          style={styles.sectionLabelBtn}
          onClick={() => setShowQuick(v => !v)}
        >
          <span style={styles.sectionLabel}>QUICK ADD</span>
          {showQuick ? <ChevronUp size={10} color="var(--text-muted)" /> : <ChevronDown size={10} color="var(--text-muted)" />}
        </button>
        {showQuick && (
          <div style={styles.quickList}>
            {QUICK_FILTERS.map(term => {
              const active = filters.some(f => f.term.toLowerCase() === term.toLowerCase())
              return (
                <button
                  key={term}
                  style={{ ...styles.quickChip, ...(active ? styles.quickChipActive : {}) }}
                  onClick={() => !active && onAdd(term)}
                  disabled={active}
                >
                  {!active && <Plus size={9} />}
                  {term}
                </button>
              )
            })}
          </div>
        )}
      </div>

      {/* Role shortcuts */}
      <div style={styles.section}>
        <div style={styles.sectionLabel}>BY ROLE</div>
        <div style={styles.quickList}>
          {ROLE_FILTERS.map(role => {
            const active = filters.some(f => f.term === role)
            return (
              <button
                key={role}
                style={{ ...styles.quickChip, ...styles.roleChip, ...(active ? styles.quickChipActive : {}) }}
                onClick={() => !active && onAdd(role)}
                disabled={active}
              >
                {role}
              </button>
            )
          })}
        </div>
      </div>

      {/* Weight legend */}
      <div style={styles.legend}>
        <div style={styles.legendTitle}>Weight scale</div>
        {[
          { label: '0.0 — ignore', color: 'var(--text-muted)' },
          { label: '0.5 — minor', color: 'var(--text-secondary)' },
          { label: '1.0 — normal', color: 'var(--text-primary)' },
          { label: '2.0 — critical', color: 'var(--accent)' },
        ].map(({ label, color }) => (
          <div key={label} style={{ ...styles.legendRow, color }}>{label}</div>
        ))}
      </div>
    </aside>
  )
}

function FilterRow({ filter, onUpdate, onRemove }) {
  const weightColor = filter.weight >= 1.8 ? 'var(--accent)'
    : filter.weight >= 1.2 ? 'var(--amber)'
    : filter.weight <= 0.3 ? 'var(--text-muted)'
    : 'var(--text-secondary)'

  return (
    <div style={{ ...styles.filterRow, opacity: filter.enabled ? 1 : 0.45 }}>
      <div style={styles.filterTop}>
        <button
          style={{ ...styles.enableDot, background: filter.enabled ? 'var(--accent)' : 'var(--border-bright)' }}
          onClick={() => onUpdate({ enabled: !filter.enabled })}
          title={filter.enabled ? 'Disable' : 'Enable'}
        />
        <span style={styles.filterTerm}>{filter.term}</span>
        <button style={styles.removeBtn} onClick={onRemove}>
          <X size={11} />
        </button>
      </div>
      <div style={styles.sliderRow}>
        <span style={styles.weightLabel}>w</span>
        <input
          type="range"
          min="0"
          max="2"
          step="0.1"
          value={filter.weight}
          onChange={e => onUpdate({ weight: parseFloat(e.target.value) })}
          style={styles.slider}
        />
        <span style={{ ...styles.weightValue, color: weightColor }}>
          {filter.weight.toFixed(1)}
        </span>
      </div>
    </div>
  )
}

const styles = {
  panel: {
    width: 260,
    flexShrink: 0,
    background: 'var(--bg-surface)',
    borderRight: '1px solid var(--border)',
    height: '100vh',
    overflowY: 'auto',
    display: 'flex',
    flexDirection: 'column',
    gap: 0,
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '16px 14px 12px',
    borderBottom: '1px solid var(--border)',
    position: 'sticky',
    top: 0,
    background: 'var(--bg-surface)',
    zIndex: 10,
  },
  headerTitle: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
  },
  headerText: {
    fontWeight: 600,
    fontSize: '0.85rem',
    letterSpacing: '0.02em',
  },
  badge: {
    background: 'var(--accent-dim)',
    color: 'var(--accent)',
    border: '1px solid var(--accent-border)',
    borderRadius: 10,
    padding: '1px 6px',
    fontSize: '0.7rem',
    fontFamily: 'var(--font-mono)',
  },
  clearBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: 4,
    fontSize: '0.7rem',
    color: 'var(--text-muted)',
    padding: '3px 6px',
    borderRadius: 'var(--radius)',
    border: '1px solid var(--border)',
    transition: 'all 0.15s',
  },
  inputRow: {
    display: 'flex',
    gap: 6,
    padding: '10px 12px',
    borderBottom: '1px solid var(--border)',
  },
  inputWrap: {
    flex: 1,
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    background: 'var(--bg-elevated)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius)',
    padding: '6px 8px',
  },
  input: {
    flex: 1,
    fontSize: '0.8rem',
    color: 'var(--text-primary)',
    background: 'transparent',
  },
  addBtn: {
    width: 30,
    height: 30,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 'var(--radius)',
    border: '1px solid var(--border)',
    color: 'var(--text-muted)',
    transition: 'all 0.15s',
    flexShrink: 0,
  },
  addBtnActive: {
    background: 'var(--accent-dim)',
    border: '1px solid var(--accent-border)',
    color: 'var(--accent)',
  },
  section: {
    padding: '10px 12px',
    borderBottom: '1px solid var(--border)',
  },
  sectionLabel: {
    fontSize: '0.65rem',
    fontFamily: 'var(--font-mono)',
    color: 'var(--text-muted)',
    letterSpacing: '0.1em',
    marginBottom: 8,
    display: 'block',
  },
  sectionLabelBtn: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    marginBottom: 8,
  },
  filterList: {
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
  },
  filterRow: {
    background: 'var(--bg-elevated)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius)',
    padding: '7px 8px',
    transition: 'opacity 0.15s',
  },
  filterTop: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    marginBottom: 5,
  },
  enableDot: {
    width: 8,
    height: 8,
    borderRadius: '50%',
    flexShrink: 0,
    cursor: 'pointer',
    transition: 'background 0.15s',
  },
  filterTerm: {
    flex: 1,
    fontSize: '0.78rem',
    color: 'var(--text-primary)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  removeBtn: {
    color: 'var(--text-muted)',
    padding: 2,
    borderRadius: 3,
    display: 'flex',
  },
  sliderRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 5,
  },
  weightLabel: {
    fontSize: '0.65rem',
    fontFamily: 'var(--font-mono)',
    color: 'var(--text-muted)',
    width: 10,
  },
  slider: {
    flex: 1,
    height: 3,
    accentColor: 'var(--accent)',
    cursor: 'pointer',
  },
  weightValue: {
    fontFamily: 'var(--font-mono)',
    fontSize: '0.72rem',
    width: 24,
    textAlign: 'right',
  },
  quickList: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 4,
  },
  quickChip: {
    display: 'flex',
    alignItems: 'center',
    gap: 3,
    padding: '3px 7px',
    borderRadius: 20,
    fontSize: '0.72rem',
    color: 'var(--text-secondary)',
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    transition: 'all 0.15s',
    cursor: 'pointer',
  },
  quickChipActive: {
    background: 'var(--accent-dim)',
    color: 'var(--accent)',
    border: '1px solid var(--accent-border)',
    cursor: 'default',
  },
  roleChip: {
    borderRadius: 4,
    fontSize: '0.7rem',
  },
  legend: {
    padding: '10px 12px',
    marginTop: 'auto',
  },
  legendTitle: {
    fontSize: '0.65rem',
    fontFamily: 'var(--font-mono)',
    color: 'var(--text-muted)',
    letterSpacing: '0.1em',
    marginBottom: 6,
    textTransform: 'uppercase',
  },
  legendRow: {
    fontSize: '0.7rem',
    fontFamily: 'var(--font-mono)',
    padding: '1px 0',
  },
}
