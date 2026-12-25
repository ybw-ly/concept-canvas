import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { LINK_COLORS, findBoard, type Project } from '../types'

function partLabel(project: Project, id: string): string {
  const board = findBoard(project, id)
  if (board) return board.name
  for (const b of project.boards) {
    const br = b.branches?.find((x) => x.id === id)
    if (br) return br.name
  }
  return id
}

function nodeLabel(project: Project, key: string): string {
  if (key.startsWith('b:')) {
    return findBoard(project, key.slice(2))?.name ?? '（已删除）'
  }
  if (key.startsWith('br:')) {
    for (const b of project.boards) {
      const br = b.branches?.find((x) => x.id === key.slice(3))
      if (br) return br.name
    }
    return '（已删除）'
  }
  if (key.startsWith('n:')) {
    const n = project.story?.notes.find((x) => x.id === key.slice(2))
    if (!n) return '（已删除）'
    if (n.kind === 'image') return '图片卡片'
    return (n.text ?? '').trim().slice(0, 18) || '空白卡片'
  }
  return key
}

export function StoryEdgeDialog() {
  const project = useStore((s) => s.project)
  const edgeId = useStore((s) => s.editingStoryEdgeId)
  const open = useStore((s) => s.openStoryEdgeEditor)
  const updateLink = useStore((s) => s.updateStoryLink)
  const deleteLinks = useStore((s) => s.deleteStoryLinks)
  const updateEdgeCard = useStore((s) => s.updateStoryEdgeCard)
  const deleteEdgeCard = useStore((s) => s.deleteStoryEdgeCard)

  const isFree = Boolean(edgeId?.startsWith('s:'))
  const link = isFree
    ? project.story?.links.find((l) => `s:${l.id}` === edgeId)
    : undefined
  const card = edgeId ? project.story?.edgeCards?.[edgeId] : undefined

  const [label, setLabel] = useState(link?.label ?? '')
  const [color, setColor] = useState(link?.color ?? LINK_COLORS[0])
  const [dashed, setDashed] = useState(Boolean(link?.dashed))
  const [cardText, setCardText] = useState(card?.text ?? '')

  const close = () => open(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!edgeId) return null
  if (isFree && !link) return null

  const parts = edgeId.startsWith('t:')
    ? edgeId.slice(2).split(':')
    : []
  const fromLabel = isFree && link
    ? nodeLabel(project, link.from)
    : partLabel(project, parts[0] ?? '')
  const toLabel = isFree && link
    ? nodeLabel(project, link.to)
    : partLabel(project, parts[1] ?? '')

  const save = () => {
    if (isFree && link) {
      updateLink(link.id, { label: label.trim(), color, dashed })
    }
    const text = cardText.trim()
    if (text) updateEdgeCard(edgeId, { text })
    else deleteEdgeCard(edgeId)
    close()
  }

  return (
    <div className="modal-backdrop" onMouseDown={close}>
      <div className="modal small" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{isFree ? '编辑连线' : '连线卡片'}</h2>
          <button className="icon-btn" onClick={close}>
            ×
          </button>
        </div>

        <div className="modal-body">
          <div className="link-route">
            <span>{fromLabel}</span>
            <i>→</i>
            <span>{toLabel}</span>
          </div>

          {!isFree && (
            <div className="edge-kind-hint">
              这是过程结构自动生成的连线，不能删除；可以在下面挂一张卡片注解。
            </div>
          )}

          {isFree && (
            <>
              <label className="field">
                <span>关系标签</span>
                <input
                  autoFocus
                  value={label}
                  placeholder="短标签，比如：影响、后来、同一条线…"
                  onChange={(e) => setLabel(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') save()
                  }}
                />
              </label>

              <div className="field">
                <span>颜色</span>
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

              <label className="check-row">
                <input
                  type="checkbox"
                  checked={dashed}
                  onChange={(e) => setDashed(e.target.checked)}
                />
                使用虚线（适合表示推测或弱关系）
              </label>
            </>
          )}

          <label className="field">
            <span>连线卡片</span>
            <textarea
              value={cardText}
              rows={4}
              autoFocus={!isFree}
              placeholder="挂在这条连线上的卡片注解：发生了什么、为什么、影响是什么…"
              onChange={(e) => setCardText(e.target.value)}
            />
          </label>
          <div className="edge-card-hint">
            卡片会显示在连线中间；双击连线或卡片可以再次编辑。
          </div>
        </div>

        <div className="modal-foot">
          {isFree && link && (
            <button
              className="btn ghost danger"
              onClick={() => {
                deleteLinks([link.id])
                close()
              }}
            >
              删除连线
            </button>
          )}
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
