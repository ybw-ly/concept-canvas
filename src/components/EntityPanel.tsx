import { useEffect, useMemo, useState } from 'react'
import { loadGlossary } from '../glossary'
import { useStore } from '../store'
import { strengthLabel } from '../utils/diff'
import {
  cardPlainText,
  entityTypeMeta,
  flattenBoards,
  periodText,
  type Board,
  type Entity,
  type Link,
  type Term,
} from '../types'

interface RelRow {
  key: string
  direction: 'out' | 'in'
  label: string
  strength: number
  otherName: string
  otherEntityId?: string
}

interface Row {
  board: Board
  notes: string[]
  rels: RelRow[]
}

export function EntityPanel() {
  const id = useStore((s) => s.entityPanelId)
  const project = useStore((s) => s.project)
  const openEntityPanel = useStore((s) => s.openEntityPanel)
  const setActiveBoard = useStore((s) => s.setActiveBoard)
  const setView = useStore((s) => s.setView)
  const focusCard = useStore((s) => s.focusCard)

  const entity = project.entities.find((e) => e.id === id)
  const [term, setTerm] = useState<Term | null>(null)

  useEffect(() => {
    setTerm(null)
    if (!entity?.termId) return
    const termId = entity.termId
    void loadGlossary()
      .then((terms) => setTerm(terms.find((item) => item.id === termId) ?? null))
      .catch(() => setTerm(null))
  }, [entity?.termId])

  const rows = useMemo(() => {
    if (!entity) return [] as Row[]
    const out: Row[] = []
    for (const { board } of flattenBoards(project)) {
      const cards = board.cards.filter((c) => c.entityId === entity.id)
      if (!cards.length) continue
      const cardIds = new Set(cards.map((c) => c.id))
      const notes = cards
        .map((c) => cardPlainText(c))
        .filter(Boolean)
      const rels: RelRow[] = []
      const seen = new Set<string>()
      for (const l of board.links as Link[]) {
        const fromMine = cardIds.has(l.from)
        const toMine = cardIds.has(l.to)
        if (!fromMine && !toMine) continue
        const otherCardId = fromMine ? l.to : l.from
        const otherCard = board.cards.find((c) => c.id === otherCardId)
        if (!otherCard) continue
        const otherEntity = otherCard.entityId
          ? project.entities.find((e) => e.id === otherCard.entityId)
          : undefined
        const key = `${fromMine ? 'out' : 'in'}:${otherCard.entityId ?? otherCard.id}:${l.label}`
        if (seen.has(key)) continue
        seen.add(key)
        rels.push({
          key,
          direction: fromMine ? 'out' : 'in',
          label: l.label || '关联',
          strength: l.strength ?? 0,
          otherName: otherEntity?.name ?? (cardPlainText(otherCard).slice(0, 14) || '普通卡片'),
          otherEntityId: otherEntity?.id,
        })
      }
      out.push({ board, notes, rels })
    }
    return out
  }, [entity, project])

  const close = () => openEntityPanel(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!id || !entity) return null

  const meta = entityTypeMeta(entity.type)

  const openBoard = (board: Board) => {
    setActiveBoard(board.id)
    setView('canvas')
    const card = board.cards.find((c) => c.entityId === entity.id)
    close()
    if (card) window.setTimeout(() => focusCard(card.id), 120)
  }

  return (
    <div className="modal-backdrop" onMouseDown={close}>
      <div className="modal entity-modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>实体轨迹</h2>
          <button className="icon-btn" onClick={close}>×</button>
        </div>

        <div className="modal-body">
          <div className="entity-head">
            <span className="entity-color" style={{ background: entity.color }} />
            <div>
              <div className="entity-name">{entity.name}</div>
              <div className="entity-sub">
                {meta.label}
                {entity.aliases?.length ? ` · 别名：${entity.aliases.join('、')}` : ''}
              </div>
            </div>
            <span className="entity-appear-count">
              出现在 {rows.length} 张画布
            </span>
          </div>

          {term && (
            <div className="entity-term">
              <span>术语库</span>
              <b>{term.source}</b>
              <i>→</i>
              <strong>{term.target}</strong>
              {term.note && <p>{term.note}</p>}
            </div>
          )}

          {rows.length === 0 ? (
            <div className="empty-hint">
              这个实体还没有出现在任何画布中。从左侧把它拖到画布上试试。
            </div>
          ) : (
            <div className="entity-trail">
              {rows.map(({ board, notes, rels }) => (
                <button
                  key={board.id}
                  className="entity-trail-row"
                  onClick={() => openBoard(board)}
                >
                  <div className="trail-time">
                    <span>{periodText(board) || '—'}</span>
                    <i className={board.kind} />
                  </div>
                  <div className="trail-main">
                    <div className="trail-title">
                      {board.name}
                      <span className="trail-kind">
                        {board.kind === 'process' ? '过程' : '时间段'}
                      </span>
                    </div>
                    {notes.length > 0 && (
                      <div className="trail-note">{notes.join(' / ')}</div>
                    )}
                    <div className="trail-rels">
                      {rels.length === 0 && (
                        <span className="trail-no-rel">这一张里没有实体关系</span>
                      )}
                      {rels.map((r) => (
                        <span
                          key={r.key}
                          className={`trail-rel ${r.direction}`}
                          title={`强弱：${strengthLabel(r.strength)}`}
                        >
                          {r.direction === 'out' ? '→' : '←'} {r.otherName}
                          <em>{r.label}</em>
                        </span>
                      ))}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="modal-foot">
          <span className="diff-foot-hint">
            同一实体在不同画布里可以处在不同的关系链中；这里按时间顺序把它们排在一起。
          </span>
          <button className="btn ghost" onClick={close}>关闭</button>
        </div>
      </div>
    </div>
  )
}
