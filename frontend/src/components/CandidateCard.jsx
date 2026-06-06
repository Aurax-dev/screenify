import { useState } from 'react'
import { ExternalLink, ChevronDown, ChevronUp, User, GraduationCap, Cpu, Code2 } from 'lucide-react'

const SCORE_COLORS = [
  [0.7, 'var(--accent)', 'var(--accent-dim)'],
  [0.5, 'var(--amber)', 'var(--amber-dim)'],
  [0.3, 'var(--blue)', 'var(--blue-dim)'],
  [0,   'var(--text-muted)', 'transparent'],
]

function scoreColor(score) {
  for (const [threshold, color, bg] of SCORE_COLORS) {
    if (score >= threshold) return { color, bg }
  }
  return { color: 'var(--text-muted)', bg: 'transparent' }
}

function RatingDots({ value, max = 5 }) {
  if (!value) return null
  return (
    <div style={{ display: 'flex', gap: 2 }}>
      {Array.from({ length: max }).map((_, i) => (
        <div key={i} style={{
          width: 5,
          height: 5,
          borderRadius: '50%',
          background: i < value ? 'var(--accent)' : 'var(--border)',
        }} />
      ))}
    </div>
  )
}

export function CandidateCard({ candidate, rank }) {
  const [expanded, setExpanded] = useState(false)
  const [snippetFilter, setSnippetFilter] = useState(null)

  const { color: scoreC, bg: scoreBg } = scoreColor(candidate.total_score)
  const hasExistingScore = candidate.score_final != null

  const topTags = candidate.matched_tags
    .slice()
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)

  return (
    <div style={styles.card}>
      {/* Rank indicator */}
      <div style={styles.rankBadge}>#{rank}</div>

      {/* Main row */}
      <div style={styles.mainRow}>
        {/* Left: identity */}
        <div style={styles.identity}>
          <div style={styles.avatar}>
            {candidate.name.charAt(0).toUpperCase()}
          </div>
          <div style={styles.identityInfo}>
            <div style={styles.name}>{candidate.name}</div>
            <div style={styles.sub}>
              <GraduationCap size={10} color="var(--text-muted)" />
              <span>{candidate.university || '—'}</span>
            </div>
            <div style={styles.sub}>
              <User size={10} color="var(--text-muted)" />
              <span style={{ color: 'var(--text-secondary)' }}>{candidate.course || candidate.role_applied || '—'}</span>
            </div>
          </div>
        </div>

        {/* Center: tags */}
        <div style={styles.tagsArea}>
          {topTags.map(tag => {
            const { color, bg } = scoreColor(tag.score)
            return (
              <button
                key={tag.filter}
                style={{ ...styles.tag, color, background: bg, borderColor: color + '44' }}
                onClick={() => setSnippetFilter(snippetFilter === tag.filter ? null : tag.filter)}
                title={`Score: ${(tag.score * 100).toFixed(0)}% — click for source`}
              >
                {tag.filter}
              </button>
            )
          })}
        </div>

        {/* Right: scores + actions */}
        <div style={styles.rightCol}>
          <div style={{ ...styles.totalScore, color: scoreC, background: scoreBg }}>
            <span style={styles.totalScoreNum}>{(candidate.total_score * 100).toFixed(0)}</span>
            <span style={styles.totalScorePct}>%</span>
          </div>
          {hasExistingScore && (
            <div style={styles.existingScore} title="Reviewer score">
              {candidate.score_final}
            </div>
          )}
          <div style={styles.actions}>
            {candidate.cv_drive_url && (
              <a
                href={candidate.cv_drive_url}
                target="_blank"
                rel="noreferrer"
                style={styles.cvLink}
                title="Open CV"
              >
                <ExternalLink size={13} />
                CV
              </a>
            )}
            <button
              style={styles.expandBtn}
              onClick={() => setExpanded(v => !v)}
            >
              {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>
          </div>
        </div>
      </div>

      {/* Snippet drawer */}
      {snippetFilter && (() => {
        const tag = candidate.matched_tags.find(t => t.filter === snippetFilter)
        if (!tag) return null
        return (
          <div style={styles.snippetDrawer}>
            <div style={styles.snippetLabel}>
              Source — <span style={{ color: 'var(--accent)' }}>{tag.filter}</span>
              <span style={styles.snippetScore}>{(tag.score * 100).toFixed(0)}% match</span>
            </div>
            <div style={styles.snippet}>"{tag.snippet}"</div>
          </div>
        )
      })()}

      {/* Expanded detail */}
      {expanded && (
        <div style={styles.expanded}>
          {/* Skills ratings */}
          <div style={styles.expandSection}>
            <div style={styles.expandLabel}>SELF-RATED SKILLS</div>
            <div style={styles.ratingsGrid}>
              {[
                { label: 'Programming', val: candidate.rating_programming },
                { label: 'Backend', val: candidate.rating_backend },
                { label: 'Embedded', val: candidate.rating_embedded },
                { label: 'Problem Solving', val: candidate.rating_problem_solving },
              ].filter(r => r.val != null).map(({ label, val }) => (
                <div key={label} style={styles.ratingRow}>
                  <span style={styles.ratingLabel}>{label}</span>
                  <RatingDots value={val} />
                </div>
              ))}
            </div>
          </div>

          {/* Tools */}
          {candidate.tools_comfortable && (
            <div style={styles.expandSection}>
              <div style={styles.expandLabel}>TOOLS & LANGUAGES</div>
              <div style={styles.toolsText}>{candidate.tools_comfortable}</div>
            </div>
          )}

          {/* Hardware */}
          {candidate.hardware_stacks && (
            <div style={styles.expandSection}>
              <div style={styles.expandLabel}>HARDWARE</div>
              <div style={styles.toolsText}>{candidate.hardware_stacks}</div>
            </div>
          )}

          {/* Project */}
          {candidate.best_project_name && (
            <div style={styles.expandSection}>
              <div style={styles.expandLabel}>BEST PROJECT</div>
              <div style={styles.projectName}>{candidate.best_project_name}</div>
            </div>
          )}

          {/* All filter scores */}
          {Object.keys(candidate.per_filter_scores).length > 0 && (
            <div style={styles.expandSection}>
              <div style={styles.expandLabel}>ALL FILTER SCORES</div>
              <div style={styles.filterScoreList}>
                {Object.entries(candidate.per_filter_scores)
                  .sort(([, a], [, b]) => b - a)
                  .map(([term, score]) => {
                    const { color } = scoreColor(score)
                    return (
                      <div key={term} style={styles.filterScoreRow}>
                        <span style={styles.filterScoreTerm}>{term}</span>
                        <div style={styles.filterScoreBar}>
                          <div style={{
                            width: `${score * 100}%`,
                            height: '100%',
                            background: color,
                            borderRadius: 2,
                            transition: 'width 0.3s',
                          }} />
                        </div>
                        <span style={{ ...styles.filterScoreVal, color }}>{(score * 100).toFixed(0)}%</span>
                      </div>
                    )
                  })}
              </div>
            </div>
          )}

          {candidate.start_date_text && (
            <div style={styles.expandSection}>
              <div style={styles.expandLabel}>AVAILABILITY</div>
              <div style={styles.toolsText}>{candidate.start_date_text}</div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

const styles = {
  card: {
    background: 'var(--bg-surface)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-lg)',
    overflow: 'hidden',
    transition: 'border-color 0.15s',
    position: 'relative',
  },
  rankBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    fontFamily: 'var(--font-mono)',
    fontSize: '0.65rem',
    color: 'var(--text-muted)',
  },
  mainRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    padding: '12px 12px 12px 36px',
  },
  identity: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    width: 220,
    flexShrink: 0,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: '50%',
    background: 'var(--bg-active)',
    border: '1px solid var(--border-bright)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontWeight: 600,
    fontSize: '0.9rem',
    color: 'var(--text-accent)',
    flexShrink: 0,
  },
  identityInfo: {
    display: 'flex',
    flexDirection: 'column',
    gap: 2,
    overflow: 'hidden',
  },
  name: {
    fontWeight: 600,
    fontSize: '0.85rem',
    color: 'var(--text-primary)',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  sub: {
    display: 'flex',
    alignItems: 'center',
    gap: 4,
    fontSize: '0.7rem',
    color: 'var(--text-muted)',
    overflow: 'hidden',
  },
  tagsArea: {
    flex: 1,
    display: 'flex',
    flexWrap: 'wrap',
    gap: 4,
    minWidth: 0,
  },
  tag: {
    padding: '3px 8px',
    borderRadius: 20,
    fontSize: '0.7rem',
    border: '1px solid',
    cursor: 'pointer',
    transition: 'all 0.15s',
    whiteSpace: 'nowrap',
  },
  rightCol: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  totalScore: {
    display: 'flex',
    alignItems: 'baseline',
    gap: 1,
    padding: '4px 8px',
    borderRadius: 'var(--radius)',
    border: '1px solid currentColor',
    opacity: 0.9,
  },
  totalScoreNum: {
    fontFamily: 'var(--font-mono)',
    fontWeight: 500,
    fontSize: '1rem',
  },
  totalScorePct: {
    fontFamily: 'var(--font-mono)',
    fontSize: '0.65rem',
  },
  existingScore: {
    fontFamily: 'var(--font-mono)',
    fontSize: '0.72rem',
    color: 'var(--text-muted)',
    padding: '3px 6px',
    border: '1px solid var(--border)',
    borderRadius: 4,
    title: 'Reviewer score',
  },
  actions: {
    display: 'flex',
    alignItems: 'center',
    gap: 4,
  },
  cvLink: {
    display: 'flex',
    alignItems: 'center',
    gap: 3,
    padding: '5px 8px',
    borderRadius: 'var(--radius)',
    border: '1px solid var(--border)',
    fontSize: '0.72rem',
    color: 'var(--text-secondary)',
    transition: 'all 0.15s',
  },
  expandBtn: {
    width: 28,
    height: 28,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 'var(--radius)',
    border: '1px solid var(--border)',
    color: 'var(--text-muted)',
  },
  snippetDrawer: {
    margin: '0 12px 8px',
    padding: '8px 10px',
    background: 'var(--bg-elevated)',
    borderRadius: 'var(--radius)',
    border: '1px solid var(--border-bright)',
  },
  snippetLabel: {
    fontFamily: 'var(--font-mono)',
    fontSize: '0.65rem',
    color: 'var(--text-muted)',
    marginBottom: 4,
    display: 'flex',
    alignItems: 'center',
    gap: 8,
  },
  snippetScore: {
    color: 'var(--text-muted)',
  },
  snippet: {
    fontSize: '0.75rem',
    color: 'var(--text-secondary)',
    fontStyle: 'italic',
    lineHeight: 1.5,
  },
  expanded: {
    borderTop: '1px solid var(--border)',
    padding: '10px 12px',
    display: 'flex',
    flexWrap: 'wrap',
    gap: 12,
  },
  expandSection: {
    flex: '1 1 180px',
    minWidth: 0,
  },
  expandLabel: {
    fontFamily: 'var(--font-mono)',
    fontSize: '0.6rem',
    color: 'var(--text-muted)',
    letterSpacing: '0.1em',
    marginBottom: 5,
  },
  ratingsGrid: {
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
  },
  ratingRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  ratingLabel: {
    fontSize: '0.72rem',
    color: 'var(--text-secondary)',
  },
  toolsText: {
    fontSize: '0.75rem',
    color: 'var(--text-secondary)',
    lineHeight: 1.5,
  },
  projectName: {
    fontSize: '0.78rem',
    color: 'var(--text-primary)',
    fontWeight: 500,
  },
  filterScoreList: {
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
  },
  filterScoreRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
  },
  filterScoreTerm: {
    fontSize: '0.7rem',
    color: 'var(--text-secondary)',
    width: 110,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    flexShrink: 0,
  },
  filterScoreBar: {
    flex: 1,
    height: 4,
    background: 'var(--border)',
    borderRadius: 2,
    overflow: 'hidden',
  },
  filterScoreVal: {
    fontFamily: 'var(--font-mono)',
    fontSize: '0.65rem',
    width: 28,
    textAlign: 'right',
  },
}
