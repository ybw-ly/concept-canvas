import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../store'
import { diffBoards, strengthLabel, type RelationChange } from '../utils/diff'
import { findBoard, flattenBoards, periodText } from '../types'

export function DiffDialog() {
  const pair = useStore((s) => s.diffPair)
  const project = useStore((s) => s.project)
  const openDiff = useStore((s) => s.openDiff)
  const setActiveBoard = useStore((s) => s.setActiveBoard)
  const setView = useStore((s) => s.setView)
  const focusCard = useStore((s) => s.focusCard)

  const [fromId, setFromId] = useState(pair?.from ?? '')
  const [toId, setToId] = useState(pair?.to ?? '')

  const close = () => openDiff(null, null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const options = useMemo(
    () =>
      flattenBoards(project)
        .map((x) => x.board)
        .filter((b) => b.kind === 'period'),
    [project],
  )

  const from = findBoard(project, fromId)
  const to = findBoard(project, toId)
  const diff = useMemo(
    () => (from && to ? diffBoards(from, to, project.entities) : null),
    [from, to, project.entities],
  )

  if (!pair) return null

  const locate = (boardId: string, entityId: string) => {
    const b = findBoard(project, boardId)
    const card = b?.cards.find((c) => c.entityId === entityId)
    setActiveBoard(boardId)
    setView('canvas')
    close()
    if (card) {
      window.setTimeout(() => focusCard(card.id), 120)
    }
  }

  const optionLabel = (id: string) => {
    const b = findBoard(project, id)
    if (!b) return id
    const p = periodText(b)
    return p ? `${p} · ${b.name}` : b.name
  }

  const renderRelation = (
    name: string,
    c: RelationChange,
  ) => {
    const arrow = c.direction === 'out' ? '→' : '←'
    const parts: string[] = []
    if (c.kind === 'added') {
      parts.push(`+ ${name} ${arrow} ${c.otherName}`)
      if (c.afterLabel) parts.push(`「${c.afterLabel}」`)
      return <span className="diff-rel added">{parts.join(' ')}</span>
    }
    if (c.kind === 'removed') {
      parts.push(`− ${name} ${arrow} ${c.otherName}`)
      if (c.beforeLabel) parts.push(`「${c.beforeLabel}」`)
      return <span className="diff-rel removed">{parts.join(' ')}</span>
    }
    if (c.kind === 'relabeled') {
      return (
        <span className="diff-rel changed">
          ~ {name} {arrow} {c.otherName}：<b>{c.beforeLabel || '空'}</b> →{' '}
          <b>{c.afterLabel || '空'}</b>
        </span>
      )
    }
    return (
      <span className="diff-rel changed">
        ~ {name} {arrow} {c.otherName} 强弱：
        <b>{strengthLabel(c.beforeStrength ?? 0)}</b> →{' '}
        <b>{strengthLabel(c.afterStrength ?? 0)}</b>
      </span>
    )
  }

  return (
    <div className="modal-backdrop" onMouseDown={close}>
      <div className="modal wide" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>关系链对比</h2>
          <button className="icon-btn" onClick={close}>×</button>
        </div>

        <div className="modal-body">
          <div className="diff-pickers">
            <label className="field">
              <span>从</span>
              <select value={fromId} onChange={(e) => setFromId(e.target.value)}>
                <option value="">选择一段时间…</option>
                {options.map((b) => (
                  <option key={b.id} value={b.id}>{optionLabel(b.id)}</option>
                ))}
              </select>
            </label>
            <button
              className="diff-swap"
              onClick={() => {
                const a = fromId
                setFromId(toId)
                setToId(a)
              }}
              title="交换"
            >
              ⇄
            </button>
            <label className="field">
              <span>到</span>
              <select value={toId} onChange={(e) => setToId(e.target.value)}>
                <option value="">选择一段时间…</option>
                {options.map((b) => (
                  <option key={b.id} value={b.id}>{optionLabel(b.id)}</option>
                ))}
              </select>
            </label>
          </div>

          {!from || !to ? (
            <div className="empty-hint">选择两张画布开始对比。</div>
          ) : !diff ? null : (
            <>
              <div className="diff-summary">
                <span className="sum added">+{diff.summary.entitiesAdded} 实体</span>
                <span className="sum removed">−{diff.summary.entitiesRemoved} 实体</span>
                <span className="sum changed">~{diff.summary.notesChanged} 备注</span>
                <span className="sum added">+{diff.summary.relationsAdded} 关系</span>
                <span className="sum removed">−{diff.summary.relationsRemoved} 关系</span>
                <span className="sum changed">~{diff.summary.relationsChanged} 关系变化</span>
              </div>

              {diff.groups.length === 0 ? (
                <div className="diff-empty">
                  没有检测到实体或关系的变化。<br />
                  <span>
                    自动对比依赖「同一个实体」的身份：请先从实体库把卡片标记为实体，
                    或从已有画布克隆出下一段。
                  </span>
                </div>
              ) : (
                <div className="diff-groups">
                  {diff.groups.map((g) => (
                    <div key={g.entityId} className={`diff-group ${g.status}`}>
                      <div className="diff-group-head">
                        <span className={`diff-status ${g.status}`}>
                          {g.status === 'added' ? '新增' : g.status === 'removed' ? '未出现' : '变化'}
                        </span>
                        <b>{g.name}</b>
                        <button
                          className="mini-link"
                          onClick={() =>
                            locate(g.status === 'removed' ? from.id : to.id, g.entityId)
                          }
                        >
                          定位
                        </button>
                      </div>

                      {g.noteChanged && (
                        <div className="diff-note">
                          <span className="diff-label">备注</span>
                          <span className="note-before">{g.noteBefore || '空'}</span>
                          <span className="note-arrow">→</span>
                          <span className="note-after">{g.noteAfter || '空'}</span>
                        </div>
                      )}

                      {g.relationChanges.length > 0 && (
                        <div className="diff-rels">
                          {g.relationChanges.map((c, i) => (
                            <div key={i} className="diff-rel-row">
                              {renderRelation(g.name, c)}
                              <button
                                className="mini-link"
                                onClick={() =>
                                  locate(
                                    c.kind === 'removed' ? from.id : to.id,
                                    c.otherId,
                                  )
                                }
                              >
                                定位
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        <div className="modal-foot">
          <span className="diff-foot-hint">
            对比的是「实体在这张画布里的关系链」：同一个实体跨画布保持身份，关系随画布变化。
          </span>
          <button className="btn ghost" onClick={close}>关闭</button>
        </div>
      </div>
    </div>
  )
}
