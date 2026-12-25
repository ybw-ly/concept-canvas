import { useEffect, useState } from 'react'
import { useStore } from '../store'
import {
  LINK_COLORS,
  cardPlainText,
  edgeEndpointLinkId,
  isEdgeEndpoint,
} from '../types'
import { strengthLabel } from '../utils/diff'

export function LinkDialog() {
  const project = useStore((s) => s.project)
  const activeBoardId = useStore((s) => s.activeBoardId)
  const editingLinkId = useStore((s) => s.editingLinkId)
  const openLinkEditor = useStore((s) => s.openLinkEditor)
  const updateLink = useStore((s) => s.updateLink)
  const deleteLinks = useStore((s) => s.deleteLinks)

  const board = project.boards.find((b) => b.id === activeBoardId) ?? project.boards[0]
  const link = board?.links.find((l) => l.id === editingLinkId)

  const [label, setLabel] = useState(link?.label ?? '')
  const [color, setColor] = useState(link?.color ?? LINK_COLORS[0])
  const [dashed, setDashed] = useState(Boolean(link?.dashed))
  const [strength, setStrength] = useState(link?.strength ?? 0)

  const close = () => openLinkEditor(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!link) return null

  const titleOf = (id: string) => {
    if (isEdgeEndpoint(id)) {
      const l = board?.links.find((x) => x.id === edgeEndpointLinkId(id))
      return l ? `「${l.label || '未命名'}」关系` : '（已删除的关系）'
    }
    const c = board?.cards.find((x) => x.id === id)
    if (!c) return '（已删除）'
    if (c.kind === 'image') return '图片'
    const t = cardPlainText(c)
    return t ? (t.length > 18 ? `${t.slice(0, 18)}…` : t) : '空白卡片'
  }

  const save = () => {
    updateLink(link.id, { label: label.trim(), color, dashed, strength })
    close()
  }

  return (
    <div className="modal-backdrop" onMouseDown={close}>
      <div className="modal small" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>编辑连线</h2>
          <button className="icon-btn" onClick={close}>
            ×
          </button>
        </div>
        <div className="modal-body">
          <div className="link-route">
            <span>{titleOf(link.from)}</span>
            <i>→</i>
            <span>{titleOf(link.to)}</span>
          </div>

          <label className="field">
            <span>关系标签（可留空）</span>
            <input
              value={label}
              autoFocus
              placeholder="如：导致 / 属于 / 证据 / 相反"
              onChange={(e) => setLabel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') save()
              }}
            />
          </label>

          <div className="field">
            <span>线条颜色</span>
            <div className="swatches link-swatches">
              {LINK_COLORS.map((c) => (
                <button
                  key={c}
                  className={`swatch${color === c ? ' active' : ''}`}
                  style={{ background: c }}
                  onClick={() => setColor(c)}
                  title={c}
                />
              ))}
            </div>
          </div>

          <div className="field">
            <span>关系强弱</span>
            <div className="strength-row">
              <input
                type="range"
                min={-2}
                max={2}
                step={1}
                value={strength}
                onChange={(e) => setStrength(Number(e.target.value))}
              />
              <b>{strengthLabel(strength)}</b>
            </div>
          </div>

          <label className="check-row">
            <input
              type="checkbox"
              checked={dashed}
              onChange={(e) => setDashed(e.target.checked)}
            />
            使用虚线（适合表示推测或弱关系）
          </label>
        </div>
        <div className="modal-foot">
          <button
            className="btn danger"
            onClick={() => {
              deleteLinks([link.id])
              close()
            }}
          >
            删除连线
          </button>
          <span className="foot-spacer" />
          <button className="btn ghost" onClick={close}>
            取消
          </button>
          <button className="btn primary" onClick={save}>
            保存
          </button>
        </div>
      </div>
    </div>
  )
}
