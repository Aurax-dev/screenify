import { useState } from 'react'
import { Save, FolderOpen, Trash2, X, Check, PlusSquare, Clock } from 'lucide-react'

export function SavesPanel({ saves, onSave, onLoad, onDelete, currentFilters, currentResults, activeSaveId }) {
  const [saveModalOpen, setSaveModalOpen] = useState(false)
  const [saveName, setSaveName] = useState('')
  const [saveDesc, setSaveDesc] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveAsNew, setSaveAsNew] = useState(false)

  const handleSave = async (asNew = false) => {
    if (!saveName.trim()) return
    setSaving(true)
    try {
      await onSave({
        name: saveName.trim(),
        description: saveDesc.trim() || null,
        filters: currentFilters,
        results: currentResults,
        saveId: (!asNew && activeSaveId) ? activeSaveId : null,
      })
      setSaveModalOpen(false)
      setSaveName('')
      setSaveDesc('')
    } finally {
      setSaving(false)
    }
  }

  const openSaveModal = (asNew = false) => {
    setSaveAsNew(asNew)
    const existing = saves.find(s => s.id === activeSaveId)
    setSaveName(asNew ? '' : (existing?.name || ''))
    setSaveDesc(asNew ? '' : (existing?.description || ''))
    setSaveModalOpen(true)
  }

  return (
    <aside style={styles.panel}>
      <div style={styles.header}>
        <div style={styles.headerTitle}>
          <Save size={13} color="var(--amber)" />
          <span style={styles.headerText}>Saved</span>
          {saves.length > 0 && (
            <span style={styles.badge}>{saves.length}</span>
          )}
        </div>
      </div>

      {/* Save actions */}
      {currentResults.length > 0 && (
        <div style={styles.saveActions}>
          <button
            style={styles.saveBtn}
            onClick={() => openSaveModal(false)}
            title={activeSaveId ? 'Save (overwrite)' : 'Save session'}
          >
            <Save size={12} />
            {activeSaveId ? 'Save' : 'Save'}
          </button>
          <button
            style={styles.saveAsBtn}
            onClick={() => openSaveModal(true)}
            title="Save as new"
          >
            <PlusSquare size={12} />
            Save As
          </button>
        </div>
      )}

      {/* Saved list */}
      <div style={styles.savesList}>
        {saves.length === 0 ? (
          <div style={styles.empty}>No saved sessions yet</div>
        ) : (
          saves.map(s => (
            <SaveItem
              key={s.id}
              save={s}
              active={s.id === activeSaveId}
              onLoad={() => onLoad(s.id)}
              onDelete={() => onDelete(s.id)}
            />
          ))
        )}
      </div>

      {/* Save modal */}
      {saveModalOpen && (
        <div style={styles.modalOverlay} onClick={() => setSaveModalOpen(false)}>
          <div style={styles.modal} onClick={e => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <span style={styles.modalTitle}>{saveAsNew || !activeSaveId ? 'Save Session' : 'Update Session'}</span>
              <button style={styles.modalClose} onClick={() => setSaveModalOpen(false)}>
                <X size={14} />
              </button>
            </div>
            <div style={styles.modalBody}>
              <label style={styles.label}>Name *</label>
              <input
                style={styles.modalInput}
                placeholder="e.g. IoT Interns — June 2026"
                value={saveName}
                onChange={e => setSaveName(e.target.value)}
                autoFocus
              />
              <label style={styles.label}>Note (optional)</label>
              <textarea
                style={{ ...styles.modalInput, height: 60, resize: 'vertical' }}
                placeholder="Any notes about this filter set…"
                value={saveDesc}
                onChange={e => setSaveDesc(e.target.value)}
              />
              <div style={styles.modalStats}>
                {currentFilters.filter(f => f.enabled).length} active filters
                · {currentResults.length} candidates
              </div>
            </div>
            <div style={styles.modalFooter}>
              <button style={styles.cancelBtn} onClick={() => setSaveModalOpen(false)}>
                Cancel
              </button>
              <button
                style={{ ...styles.confirmBtn, opacity: (!saveName.trim() || saving) ? 0.5 : 1 }}
                onClick={() => handleSave(saveAsNew)}
                disabled={!saveName.trim() || saving}
              >
                <Check size={13} />
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  )
}

function SaveItem({ save, active, onLoad, onDelete }) {
  const [confirmDelete, setConfirmDelete] = useState(false)
  const date = new Date(save.updated_at).toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short',
  })

  return (
    <div style={{ ...styles.saveItem, ...(active ? styles.saveItemActive : {}) }}>
      <button style={styles.saveItemMain} onClick={onLoad}>
        <div style={styles.saveItemName}>{save.name}</div>
        <div style={styles.saveItemMeta}>
          <Clock size={9} />
          {date} · {save.candidate_count} candidates
        </div>
        {save.description && (
          <div style={styles.saveItemDesc}>{save.description}</div>
        )}
      </button>
      <div style={styles.saveItemActions}>
        <button
          style={styles.loadBtn}
          onClick={onLoad}
          title="Load session"
        >
          <FolderOpen size={11} />
        </button>
        {confirmDelete ? (
          <button
            style={{ ...styles.deleteBtn, color: 'var(--red)' }}
            onClick={() => { onDelete(); setConfirmDelete(false) }}
            title="Confirm delete"
          >
            <Check size={11} />
          </button>
        ) : (
          <button
            style={styles.deleteBtn}
            onClick={() => setConfirmDelete(true)}
            title="Delete"
          >
            <Trash2 size={11} />
          </button>
        )}
      </div>
    </div>
  )
}

const styles = {
  panel: {
    width: 220,
    flexShrink: 0,
    background: 'var(--bg-surface)',
    borderLeft: '1px solid var(--border)',
    height: '100vh',
    overflowY: 'auto',
    display: 'flex',
    flexDirection: 'column',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '16px 12px 12px',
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
  },
  badge: {
    background: 'var(--amber-dim)',
    color: 'var(--amber)',
    border: '1px solid rgba(240,160,48,0.3)',
    borderRadius: 10,
    padding: '1px 6px',
    fontSize: '0.7rem',
    fontFamily: 'var(--font-mono)',
  },
  saveActions: {
    display: 'flex',
    gap: 6,
    padding: '10px 10px',
    borderBottom: '1px solid var(--border)',
  },
  saveBtn: {
    flex: 1,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    padding: '6px',
    borderRadius: 'var(--radius)',
    background: 'var(--amber-dim)',
    border: '1px solid rgba(240,160,48,0.3)',
    color: 'var(--amber)',
    fontSize: '0.75rem',
    fontWeight: 500,
    transition: 'all 0.15s',
  },
  saveAsBtn: {
    flex: 1,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    padding: '6px',
    borderRadius: 'var(--radius)',
    border: '1px solid var(--border)',
    color: 'var(--text-secondary)',
    fontSize: '0.75rem',
    transition: 'all 0.15s',
  },
  savesList: {
    display: 'flex',
    flexDirection: 'column',
    gap: 0,
    flex: 1,
    overflowY: 'auto',
  },
  empty: {
    padding: '20px 12px',
    fontSize: '0.75rem',
    color: 'var(--text-muted)',
    textAlign: 'center',
  },
  saveItem: {
    display: 'flex',
    alignItems: 'stretch',
    borderBottom: '1px solid var(--border)',
    transition: 'background 0.1s',
  },
  saveItemActive: {
    background: 'var(--amber-dim)',
  },
  saveItemMain: {
    flex: 1,
    padding: '9px 10px',
    textAlign: 'left',
    display: 'flex',
    flexDirection: 'column',
    gap: 2,
  },
  saveItemName: {
    fontSize: '0.78rem',
    fontWeight: 500,
    color: 'var(--text-primary)',
    lineHeight: 1.3,
  },
  saveItemMeta: {
    display: 'flex',
    alignItems: 'center',
    gap: 4,
    fontSize: '0.65rem',
    color: 'var(--text-muted)',
    fontFamily: 'var(--font-mono)',
  },
  saveItemDesc: {
    fontSize: '0.68rem',
    color: 'var(--text-muted)',
    marginTop: 2,
    fontStyle: 'italic',
  },
  saveItemActions: {
    display: 'flex',
    flexDirection: 'column',
    gap: 0,
    borderLeft: '1px solid var(--border)',
  },
  loadBtn: {
    flex: 1,
    padding: '0 8px',
    color: 'var(--text-muted)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    transition: 'color 0.15s',
  },
  deleteBtn: {
    flex: 1,
    padding: '0 8px',
    color: 'var(--text-muted)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    transition: 'color 0.15s',
    borderTop: '1px solid var(--border)',
  },
  modalOverlay: {
    position: 'fixed',
    inset: 0,
    background: 'rgba(0,0,0,0.6)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 100,
  },
  modal: {
    background: 'var(--bg-elevated)',
    border: '1px solid var(--border-bright)',
    borderRadius: 'var(--radius-lg)',
    width: 360,
    overflow: 'hidden',
  },
  modalHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '12px 14px',
    borderBottom: '1px solid var(--border)',
  },
  modalTitle: {
    fontWeight: 600,
    fontSize: '0.85rem',
  },
  modalClose: {
    color: 'var(--text-muted)',
    padding: 4,
  },
  modalBody: {
    padding: '14px',
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
  },
  label: {
    fontSize: '0.7rem',
    color: 'var(--text-muted)',
    fontFamily: 'var(--font-mono)',
    letterSpacing: '0.05em',
  },
  modalInput: {
    width: '100%',
    padding: '7px 10px',
    background: 'var(--bg-surface)',
    border: '1px solid var(--border-bright)',
    borderRadius: 'var(--radius)',
    fontSize: '0.82rem',
    color: 'var(--text-primary)',
    outline: 'none',
  },
  modalStats: {
    fontSize: '0.7rem',
    color: 'var(--text-muted)',
    fontFamily: 'var(--font-mono)',
    paddingTop: 2,
  },
  modalFooter: {
    display: 'flex',
    gap: 6,
    padding: '10px 14px',
    borderTop: '1px solid var(--border)',
    justifyContent: 'flex-end',
  },
  cancelBtn: {
    padding: '6px 12px',
    borderRadius: 'var(--radius)',
    border: '1px solid var(--border)',
    color: 'var(--text-secondary)',
    fontSize: '0.8rem',
  },
  confirmBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: 5,
    padding: '6px 14px',
    borderRadius: 'var(--radius)',
    background: 'var(--amber-dim)',
    border: '1px solid rgba(240,160,48,0.4)',
    color: 'var(--amber)',
    fontSize: '0.8rem',
    fontWeight: 500,
  },
}
