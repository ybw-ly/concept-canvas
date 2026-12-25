import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { findBoard } from '../types'

export function PeriodDialog() {
  const id = useStore((s) => s.periodDialogBoardId)
  const board = useStore((s) => findBoard(s.project, id))
  const rootId = useStore((s) => s.project.rootId)
  const updateBoardMeta = useStore((s) => s.updateBoardMeta)
  const openPeriodDialog = useStore((s) => s.openPeriodDialog)
  const deleteBoard = useStore((s) => s.deleteBoard)

  const [name, setName] = useState(board?.name ?? '')
  const [label, setLabel] = useState(board?.period?.label ?? '')
  const [start, setStart] = useState(board?.period?.start ?? '')
  const [end, setEnd] = useState(board?.period?.end ?? '')
  const [summary, setSummary] = useState(board?.summary ?? '')

  const close = () => openPeriodDialog(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!id || !board) return null

  const save = () => {
    updateBoardMeta(board.id, {
      name: name.trim() || board.name,
      period: { label: label.trim(), start: start.trim(), end: end.trim() },
      summary: summary.trim(),
    })
    close()
  }

  return (
    <div className="modal-backdrop" onMouseDown={close}>
      <div className="modal small" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{board.kind === 'process' ? '编辑过程' : '编辑时间段'}</h2>
          <button className="icon-btn" onClick={close}>×</button>
        </div>
        <div className="modal-body">
          <label className="field">
            <span>名称</span>
            <input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </label>

          <label className="field">
            <span>时间标签（自由文本，如「2021 Q1」「并购前」）</span>
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="可以留空"
            />
          </label>

          <div className="two-cols">
            <label className="field">
              <span>开始</span>
              <input
                value={start}
                onChange={(e) => setStart(e.target.value)}
                placeholder="2021 / 2021-03"
              />
            </label>
            <label className="field">
              <span>结束</span>
              <input
                value={end}
                onChange={(e) => setEnd(e.target.value)}
                placeholder="2022 / 2021-12"
              />
            </label>
          </div>

          <label className="field">
            <span>这一段发生了什么</span>
            <textarea
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              rows={4}
              placeholder="这一段时间的总体说明；过程画布可以写这条过程的主线。"
            />
          </label>
        </div>
        <div className="modal-foot">
          {board.id !== rootId && (
            <button
              className="btn danger"
              onClick={() => {
                const kids = board.branches?.length
                  ? `它会连同 ${board.branches.length} 条分支下的所有画布一起删除。`
                  : '它下面的画布也会一起删除。'
                if (confirm(`删除「${board.name}」？${kids}`)) {
                  deleteBoard(board.id)
                  close()
                }
              }}
            >
              删除
            </button>
          )}
          <span className="foot-spacer" />
          <button className="btn ghost" onClick={close}>取消</button>
          <button className="btn primary" onClick={save}>保存</button>
        </div>
      </div>
    </div>
  )
}
