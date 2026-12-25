import { useMemo, useState } from 'react'
import { useStore } from '../store'
import {
  cardPlainText,
  entityTypeMeta,
  findBoard,
  flattenBoards,
  periodText,
} from '../types'

export function Sidebar({ embedded = false }: { embedded?: boolean } = {}) {
  const project = useStore((s) => s.project)
  const activeBoardId = useStore((s) => s.activeBoardId)
  const setActiveBoard = useStore((s) => s.setActiveBoard)
  const setView = useStore((s) => s.setView)
  const addPeriod = useStore((s) => s.addPeriod)
  const renameBoard = useStore((s) => s.renameBoard)
  const deleteBoard = useStore((s) => s.deleteBoard)
  const focusCard = useStore((s) => s.focusCard)
  const openEntityPanel = useStore((s) => s.openEntityPanel)
  const openEntityDialog = useStore((s) => s.openEntityDialog)

  const [q, setQ] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')

  const board = findBoard(project, activeBoardId) ?? project.boards[0]
  const tree = useMemo(() => flattenBoards(project), [project])

  const cards = useMemo(() => {
    if (!board) return []
    const query = q.trim().toLowerCase()
    if (!query) return board.cards
    return board.cards.filter((c) => cardPlainText(c).toLowerCase().includes(query))
  }, [board, q])

  const addBoard = () => {
    if (!board) return
    if (board.kind === 'process') {
      addPeriod(board.id, board.branches?.[0]?.id ?? null)
    } else {
      addPeriod(board.parentId ?? project.rootId, board.branchId)
    }
  }

  const entityAppearances = useMemo(() => {
    const m = new Map<string, number>()
    for (const b of project.boards) {
      for (const c of b.cards) {
        if (c.entityId) m.set(c.entityId, (m.get(c.entityId) ?? 0) + 1)
      }
    }
    return m
  }, [project.boards])

  return (
    <aside className={`sidebar${embedded ? ' embedded' : ''}`}>
      <div className="side-head">
        <span>画布</span>
        <span className="side-count">{project.boards.length}</span>
        <button className="mini-btn" onClick={addBoard} title="新建一段">
          ＋
        </button>
      </div>

      <div className="board-list">
        {tree.map(({ board: b, depth }) => (
          <div
            key={b.id}
            className={`board-row kind-${b.kind}${b.id === board?.id ? ' active' : ''}`}
            style={{ paddingLeft: 6 + depth * 13 }}
            onClick={() => {
              setActiveBoard(b.id)
              setView(embedded ? 'study' : 'canvas')
            }}
            title={b.summary || b.name}
          >
            <span className={`board-mark ${b.kind}`}>
              {b.kind === 'process' ? '◈' : '•'}
            </span>
            {editingId === b.id ? (
              <input
                className="board-input"
                value={draft}
                autoFocus
                onChange={(e) => setDraft(e.target.value)}
                onBlur={() => {
                  renameBoard(b.id, draft)
                  setEditingId(null)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                  if (e.key === 'Escape') setEditingId(null)
                }}
                onClick={(e) => e.stopPropagation()}
              />
            ) : (
              <span
                className="board-name"
                onDoubleClick={(e) => {
                  e.stopPropagation()
                  setEditingId(b.id)
                  setDraft(b.name)
                }}
                title="双击重命名"
              >
                {b.name}
                {periodText(b) && <em className="board-period">{periodText(b)}</em>}
              </span>
            )}
            <span className="board-num">{b.cards.length}</span>
            <button
              className="row-del"
              title="删除画布"
              onClick={(e) => {
                e.stopPropagation()
                if (
                  confirm(
                    b.kind === 'process'
                      ? `删除过程「${b.name}」及其下面的所有画布？`
                      : `删除「${b.name}」？`,
                  )
                ) {
                  deleteBoard(b.id)
                }
              }}
            >
              ×
            </button>
          </div>
        ))}
      </div>

      <div className="side-divider" />

      <div className="side-head">
        <span>实体</span>
        <span className="side-count">{project.entities.length}</span>
        <button
          className="mini-btn"
          onClick={() => openEntityDialog({ mode: 'new' })}
          title="新建实体"
        >
          ＋
        </button>
      </div>

      <div className="entity-list">
        {project.entities.map((e) => {
          const meta = entityTypeMeta(e.type)
          return (
            <div
              key={e.id}
              className="entity-row"
              data-entity-id={e.id}
              draggable
              onDragStart={(ev) => {
                ev.dataTransfer.setData('application/x-weave-entity', e.id)
                ev.dataTransfer.effectAllowed = 'copy'
              }}
              onClick={() => openEntityPanel(e.id)}
              title="点击查看轨迹；拖到画布上创建实体卡"
            >
              <span className="entity-dot" style={{ background: e.color }} />
              <span className="entity-name">{e.name}</span>
              <span className="entity-type">{meta.label}</span>
              <span className="entity-num">{entityAppearances.get(e.id) ?? 0}</span>
            </div>
          )
        })}
        {project.entities.length === 0 && (
          <div className="empty-hint">
            还没有实体。把一张文字卡「设为实体」，或点右上角 ＋ 新建。
          </div>
        )}
      </div>

      <div className="side-divider" />

      <div className="side-head">
        <span>卡片</span>
        <span className="side-count">{board?.cards.length ?? 0}</span>
      </div>
      <div className="side-search">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="在卡片里找…"
        />
        {q && (
          <button className="search-clear" onClick={() => setQ('')}>
            ×
          </button>
        )}
      </div>

      <div className="card-list">
        {cards.map((c) => {
          const ent = c.entityId
            ? project.entities.find((e) => e.id === c.entityId)
            : undefined
          const text = cardPlainText(c)
          return (
            <button key={c.id} className="card-row" onClick={() => focusCard(c.id)}>
              <span className={`card-kind ${c.kind}${ent ? ' entity' : ''}`}>
                {ent ? 'E' : c.kind === 'text' ? 'T' : '▣'}
              </span>
              <span className="card-preview">
                {ent ? `${ent.name}${text ? ` · ${text}` : ''}` : text || (c.kind === 'image' ? '图片' : '空白文字卡')}
              </span>
            </button>
          )
        })}
        {cards.length === 0 && (
          <div className="empty-hint">
            {q ? '没有匹配的卡片。' : '画布还是空的。双击空白处开始。'}
          </div>
        )}
      </div>

      <div className="side-foot">
        {project.boards.filter((b) => b.kind === 'period').length} 段 ·{' '}
        {project.entities.length} 实体 · {board?.links.length ?? 0} 关系
      </div>
    </aside>
  )
}
