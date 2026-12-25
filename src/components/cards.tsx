import { memo, useEffect, useRef, useState } from 'react'
import { Handle, NodeResizer, Position, type NodeProps } from '@xyflow/react'
import { useStore } from '../store'
import {
  entityTypeMeta,
  toneOf,
  uid,
  type Card,
  type Mark,
  type MarkKind,
} from '../types'
import { anchorFromPoint } from '../utils/anchors'

const MARK_COLORS = ['#e8503a', '#f0a93b', '#4fb3a3', '#6ea8fe', '#ffffff', '#1f2430']

function useCard(id: string) {
  // 画布里的卡片节点只属于当前画布：不再每次状态变更都遍历所有画布
  return useStore((s) => {
    const b =
      s.project.boards.find((x) => x.id === s.activeBoardId) ??
      s.project.boards.find((x) => x.kind === 'period') ??
      s.project.boards[0]
    return b?.cards.find((x) => x.id === id)
  })
}

/** React Flow 需要节点上有 handle 才会渲染边；位置由自定义边自己算，这里只留两个不可见锚点 */
function GhostHandles() {
  return (
    <>
      <Handle
        type="target"
        position={Position.Top}
        id="ghost-t"
        isConnectable={false}
        className="ghost-handle"
      />
      <Handle
        type="source"
        position={Position.Top}
        id="ghost-s"
        isConnectable={false}
        className="ghost-handle"
      />
    </>
  )
}

function Resize({ id, selected }: { id: string; selected: boolean }) {
  const pushHistory = useStore((s) => s.pushHistory)
  const updateCard = useStore((s) => s.updateCard)
  return (
    <NodeResizer
      minWidth={140}
      minHeight={80}
      isVisible={selected}
      lineClassName="resize-line"
      handleClassName="resize-handle"
      onResizeStart={() => pushHistory()}
      onResizeEnd={(_, p) =>
        updateCard(id, { w: Math.round(p.width), h: Math.round(p.height) })
      }
    />
  )
}

/** 卡片四条边上的透明感应带：按住任意位置即可拉线，锚点就是按下的那个点 */
function BorderZones({ card, disabled }: { card: Card; disabled?: boolean }) {
  const startLink = useStore((s) => s.startLink)
  if (disabled) return null

  const begin = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    const shell = (e.currentTarget as HTMLElement).closest('.node-shell') as HTMLElement | null
    const r = (shell ?? (e.currentTarget as HTMLElement)).getBoundingClientRect()
    if (!r.width || !r.height) return
    const lx = ((e.clientX - r.left) / r.width) * card.w
    const ly = ((e.clientY - r.top) / r.height) * card.h
    const anchor = anchorFromPoint(lx, ly, card.w, card.h)
    startLink(card.id, anchor, e.clientX, e.clientY)
  }

  return (
    <>
      <div className="edge-zone top nodrag nopan" onPointerDown={begin} />
      <div className="edge-zone right nodrag nopan" onPointerDown={begin} />
      <div className="edge-zone bottom nodrag nopan" onPointerDown={begin} />
      <div className="edge-zone left nodrag nopan" onPointerDown={begin} />
    </>
  )
}

function TextCardNodeImpl({ id, selected }: NodeProps) {
  const card = useCard(id)
  const updateCard = useStore((s) => s.updateCard)
  const pushHistory = useStore((s) => s.pushHistory)
  const focusCardId = useStore((s) => s.focusCardId)
  const clearFocus = useStore((s) => s.clearFocus)
  const openCardSource = useStore((s) => s.openCardSource)
  const entity = useStore((s) =>
    card?.entityId ? s.project.entities.find((e) => e.id === card.entityId) : undefined,
  )

  const bodyRef = useRef<HTMLDivElement>(null)
  const editingRef = useRef(false)

  useEffect(() => {
    const el = bodyRef.current
    if (!el) return
    const next = card?.html ?? ''
    if (document.activeElement !== el && el.innerHTML !== next) {
      el.innerHTML = next
    }
  }, [card?.html, card?.id])

  useEffect(() => {
    if (focusCardId !== id) return
    const el = bodyRef.current
    if (el) {
      el.focus()
      const range = document.createRange()
      range.selectNodeContents(el)
      range.collapse(false)
      const sel = window.getSelection()
      sel?.removeAllRanges()
      sel?.addRange(range)
    }
    clearFocus()
  }, [focusCardId, id, clearFocus])

  if (!card) return null
  const tone = toneOf(card)
  const referenceCount = (card.sourceIds?.length ?? 0) + (card.documentRefs?.length ?? 0)
  const pageBookmark = card.documentRefs?.[0]?.page
  const empty = !(card.html ?? '')
    .replace(/<br\s*\/?>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, '')
    .trim()

  return (
    <div className="node-shell">
      <GhostHandles />
      <Resize id={id} selected={selected} />
      <div className="tape" />
      <div
        className={`card text-card${selected ? ' selected' : ''}${entity ? ' has-entity' : ''}`}
        style={{ ['--card-bg' as string]: tone.bg, ['--card-ink' as string]: tone.ink }}
      >
        <div className="card-grip">
          <span />
          <span />
          <span />
        </div>
        {entity && (
          <div className="entity-tag" style={{ ['--ec' as string]: entity.color }}>
            <span className="entity-tag-dot" />
            <b>{entity.name}</b>
            <span className="entity-tag-type">{entityTypeMeta(entity.type).label}</span>
          </div>
        )}
        {empty && (
          <div className="card-placeholder">
            {entity ? '写下它在这个语境中的角色…' : '写点什么…'}
          </div>
        )}
        {referenceCount > 0 && (
          <button
            className="card-source-badge nodrag nopan"
            title="回到这张卡片关联的电子书页或原文段落"
            onPointerDown={(event) => event.stopPropagation()}
            onDoubleClick={(event) => event.stopPropagation()}
            onClick={() => openCardSource(id)}
          >
            {pageBookmark ? `↪ P.${pageBookmark}${referenceCount > 1 ? ` · ${referenceCount}` : ''}` : `§ ${referenceCount}`}
          </button>
        )}
        <div
          className="card-body nodrag nopan nowheel"
          ref={bodyRef}
          contentEditable
          suppressContentEditableWarning
          spellCheck={false}
          onFocus={() => {
            if (!editingRef.current) {
              editingRef.current = true
              pushHistory()
            }
          }}
          onBlur={() => {
            editingRef.current = false
            const el = bodyRef.current
            if (el) updateCard(id, { html: el.innerHTML })
          }}
          onInput={(e) => {
            updateCard(id, { html: e.currentTarget.innerHTML })
          }}
          onPaste={(e) => {
            e.preventDefault()
            const text = e.clipboardData.getData('text/plain')
            document.execCommand('insertText', false, text)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault()
              ;(e.currentTarget as HTMLDivElement).blur()
            }
            e.stopPropagation()
          }}
        />
      </div>
      <BorderZones card={card} />
    </div>
  )
}

export const TextCardNode = memo(TextCardNodeImpl)

function renderMarkShape(m: Mark, size: { w: number; h: number }, draft: boolean) {
  const sw = Math.max(1.4, m.width * Math.max(size.w, 1))
  const common = {
    stroke: m.color,
    strokeWidth: sw,
    fill: 'none',
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    opacity: draft ? 0.7 : 1,
  }

  if (m.kind === 'pen') {
    const pts = (m.points ?? [])
      .map((p) => `${(p.x * size.w).toFixed(1)},${(p.y * size.h).toFixed(1)}`)
      .join(' ')
    return <polyline key={m.id} points={pts} {...common} />
  }
  if (m.kind === 'rect') {
    const x = Math.min(m.x1 ?? 0, m.x2 ?? 0) * size.w
    const y = Math.min(m.y1 ?? 0, m.y2 ?? 0) * size.h
    const w = Math.abs((m.x2 ?? 0) - (m.x1 ?? 0)) * size.w
    const h = Math.abs((m.y2 ?? 0) - (m.y1 ?? 0)) * size.h
    return <rect key={m.id} x={x} y={y} width={w} height={h} rx={3} {...common} />
  }
  if (m.kind === 'ellipse') {
    const cx = (((m.x1 ?? 0) + (m.x2 ?? 0)) / 2) * size.w
    const cy = (((m.y1 ?? 0) + (m.y2 ?? 0)) / 2) * size.h
    const rx = (Math.abs((m.x2 ?? 0) - (m.x1 ?? 0)) / 2) * size.w
    const ry = (Math.abs((m.y2 ?? 0) - (m.y1 ?? 0)) / 2) * size.h
    return <ellipse key={m.id} cx={cx} cy={cy} rx={rx} ry={ry} {...common} />
  }

  // arrow
  const x1 = (m.x1 ?? 0) * size.w
  const y1 = (m.y1 ?? 0) * size.h
  const x2 = (m.x2 ?? 0) * size.w
  const y2 = (m.y2 ?? 0) * size.h
  const angle = Math.atan2(y2 - y1, x2 - x1)
  const head = Math.max(9, sw * 4.2)
  const back = head * 0.82
  const lx = x2 - Math.cos(angle) * back
  const ly = y2 - Math.sin(angle) * back
  const p1 = `${x2},${y2}`
  const p2 = `${x2 - head * Math.cos(angle - 0.42)},${y2 - head * Math.sin(angle - 0.42)}`
  const p3 = `${x2 - head * Math.cos(angle + 0.42)},${y2 - head * Math.sin(angle + 0.42)}`
  return (
    <g key={m.id} opacity={draft ? 0.7 : 1}>
      <line x1={x1} y1={y1} x2={lx} y2={ly} {...common} />
      <polygon points={`${p2} ${p3} ${p1}`} fill={m.color} stroke="none" />
    </g>
  )
}

function ImageCardNodeImpl({ id, selected }: NodeProps) {
  const card = useCard(id)
  const assets = useStore((s) => s.project.assets)
  const openLightbox = useStore((s) => s.openLightbox)
  const addMark = useStore((s) => s.addMark)
  const removeLastMark = useStore((s) => s.removeLastMark)
  const clearMarks = useStore((s) => s.clearMarks)
  const openCardSource = useStore((s) => s.openCardSource)

  const [annotating, setAnnotating] = useState(false)
  const [tool, setTool] = useState<MarkKind>('pen')
  const [color, setColor] = useState(MARK_COLORS[0])
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [, bump] = useState(0)

  const surfaceRef = useRef<HTMLDivElement>(null)
  const draftRef = useRef<Mark | null>(null)

  useEffect(() => {
    const el = surfaceRef.current
    if (!el) return
    const measure = () => {
      const r = el.getBoundingClientRect()
      setSize({ w: r.width, h: r.height })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [card?.id])

  if (!card) return null
  const src = card.assetId ? assets[card.assetId] : undefined
  const marks = card.marks ?? []
  const referenceCount = (card.sourceIds?.length ?? 0) + (card.documentRefs?.length ?? 0)
  const pageBookmark = card.documentRefs?.[0]?.page

  const toNorm = (e: React.PointerEvent) => {
    const r = surfaceRef.current?.getBoundingClientRect()
    if (!r || !r.width || !r.height) return { x: 0, y: 0 }
    return {
      x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)),
      y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)),
    }
  }

  const startDraw = (e: React.PointerEvent) => {
    if (!annotating || e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    const p = toNorm(e)
    const mark: Mark = {
      id: uid('mark'),
      kind: tool,
      color,
      width: 0.0075,
      ...(tool === 'pen'
        ? { points: [p] }
        : { x1: p.x, y1: p.y, x2: p.x, y2: p.y }),
    }
    draftRef.current = mark
    bump((n) => n + 1)
    ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
  }

  const moveDraw = (e: React.PointerEvent) => {
    const d = draftRef.current
    if (!d) return
    e.preventDefault()
    const p = toNorm(e)
    if (d.kind === 'pen') d.points = [...(d.points ?? []), p]
    else {
      d.x2 = p.x
      d.y2 = p.y
    }
    bump((n) => n + 1)
  }

  const endDraw = () => {
    const d = draftRef.current
    if (!d) return
    const valid =
      d.kind === 'pen'
        ? (d.points?.length ?? 0) >= 2
        : Math.hypot((d.x2 ?? 0) - (d.x1 ?? 0), (d.y2 ?? 0) - (d.y1 ?? 0)) > 0.008
    if (valid) addMark(id, d)
    draftRef.current = null
    bump((n) => n + 1)
  }

  return (
    <div className="node-shell">
      <GhostHandles />
      <Resize id={id} selected={selected} />
      <div className={`card image-card${selected ? ' selected' : ''}${annotating ? ' annotating' : ''}`}>
        <div className="card-grip image-grip" />
        <div className="image-canvas" ref={surfaceRef}>
          {src ? (
            <img
              className="card-image"
              src={src}
              alt=""
              draggable={false}
              onDoubleClick={() => {
                if (!annotating && card.assetId) openLightbox(card.assetId)
              }}
            />
          ) : (
            <div className="image-missing">图片资源缺失</div>
          )}

          <svg
            className={`mark-layer${annotating ? ' active' : ''}`}
            width={size.w}
            height={size.h}
            onPointerDown={startDraw}
            onPointerMove={moveDraw}
            onPointerUp={endDraw}
            onPointerCancel={endDraw}
          >
            {marks.map((m) => renderMarkShape(m, size, false))}
            {draftRef.current && renderMarkShape(draftRef.current, size, true)}
          </svg>

          {annotating && (
            <div
              className="annot-bar nodrag nopan"
              onPointerDown={(e) => e.stopPropagation()}
            >
              {(
                [
                  ['pen', '✎', '画笔'],
                  ['arrow', '↗', '箭头'],
                  ['rect', '▭', '矩形'],
                  ['ellipse', '◯', '圈'],
                ] as const
              ).map(([k, ico, tip]) => (
                <button
                  key={k}
                  className={`annot-tool${tool === k ? ' on' : ''}`}
                  title={tip}
                  onClick={() => setTool(k)}
                >
                  {ico}
                </button>
              ))}
              <span className="annot-sep" />
              {MARK_COLORS.map((c) => (
                <button
                  key={c}
                  className={`annot-dot${color === c ? ' on' : ''}`}
                  style={{ background: c }}
                  onClick={() => setColor(c)}
                  title={c}
                />
              ))}
              <span className="annot-sep" />
              <button
                className="annot-tool"
                title="撤销上一笔"
                disabled={!marks.length}
                onClick={() => removeLastMark(id)}
              >
                ↶
              </button>
              <button
                className="annot-tool"
                title="清除全部标注"
                disabled={!marks.length}
                onClick={() => {
                  if (marks.length && confirm('清除这张图上的全部标注？')) clearMarks(id)
                }}
              >
                ⌫
              </button>
              <button className="annot-done" onClick={() => setAnnotating(false)}>
                完成
              </button>
            </div>
          )}
        </div>

        <button
          className={`annot-toggle nodrag${annotating ? ' on' : ''}`}
          title="在图片上标注"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setAnnotating((v) => !v)}
        >
          ✎
        </button>
        {!annotating && <div className="image-badge">双击看大图</div>}
        {referenceCount > 0 && (
          <button
            className="card-source-badge image-source-badge nodrag nopan"
            title="回到这张卡片关联的电子书页或原文段落"
            onPointerDown={(event) => event.stopPropagation()}
            onDoubleClick={(event) => event.stopPropagation()}
            onClick={() => openCardSource(id)}
          >
            {pageBookmark ? `↪ P.${pageBookmark}${referenceCount > 1 ? ` · ${referenceCount}` : ''}` : `§ ${referenceCount}`}
          </button>
        )}
      </div>
      <BorderZones card={card} disabled={annotating} />
    </div>
  )
}

export const ImageCardNode = memo(ImageCardNodeImpl)
