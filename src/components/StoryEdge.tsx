import { memo } from 'react'
import {
  BaseEdge,
  EdgeLabelRenderer,
  Position,
  getBezierPath,
  useInternalNode,
  type EdgeProps,
} from '@xyflow/react'
import { useStore } from '../store'

interface StoryEdgeData extends Record<string, unknown> {
  kind?: 'process' | 'branch' | 'chain' | 'free'
  label?: string
  color?: string
  dashed?: boolean
}

interface Rect {
  x: number
  y: number
  w: number
  h: number
}

function rectOf(node: {
  internals: { positionAbsolute: { x: number; y: number } }
  measured?: { width?: number; height?: number }
}): Rect {
  return {
    x: node.internals.positionAbsolute.x,
    y: node.internals.positionAbsolute.y,
    w: node.measured?.width ?? 0,
    h: node.measured?.height ?? 0,
  }
}

function edgePoint(cx: number, cy: number, tx: number, ty: number, w: number, h: number) {
  const dx = tx - cx
  const dy = ty - cy
  if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return { x: cx, y: cy }
  const sx = dx === 0 ? Infinity : w / 2 / Math.abs(dx)
  const sy = dy === 0 ? Infinity : h / 2 / Math.abs(dy)
  const s = Math.min(sx, sy)
  return { x: cx + dx * s, y: cy + dy * s }
}

function StoryEdgeImpl({ id, source, target, data, selected, markerEnd }: EdgeProps) {
  const sNode = useInternalNode(source)
  const tNode = useInternalNode(target)
  const openStoryEdgeEditor = useStore((s) => s.openStoryEdgeEditor)
  const card = useStore((s) => s.project.story?.edgeCards?.[id])

  if (!sNode || !tNode) return null
  const sr = rectOf(sNode)
  const tr = rectOf(tNode)
  if (!sr.w || !tr.w) return null

  const d = (data ?? {}) as StoryEdgeData
  const kind = d.kind ?? 'chain'
  const isFree = kind === 'free'

  const sc = { x: sr.x + sr.w / 2, y: sr.y + sr.h / 2 }
  const tc = { x: tr.x + tr.w / 2, y: tr.y + tr.h / 2 }
  const sp = edgePoint(sc.x, sc.y, tc.x, tc.y, sr.w, sr.h)
  const tp = edgePoint(tc.x, tc.y, sc.x, sc.y, tr.w, tr.h)

  const dx = tc.x - sc.x
  const dy = tc.y - sc.y
  const horizontal = Math.abs(dx) >= Math.abs(dy)
  const sourcePosition = horizontal
    ? dx >= 0
      ? Position.Right
      : Position.Left
    : dy >= 0
      ? Position.Bottom
      : Position.Top
  const targetPosition = horizontal
    ? dx >= 0
      ? Position.Left
      : Position.Right
    : dy >= 0
      ? Position.Top
      : Position.Bottom

  const [path, labelX, labelY] = getBezierPath({
    sourceX: sp.x,
    sourceY: sp.y,
    sourcePosition,
    targetX: tp.x,
    targetY: tp.y,
    targetPosition,
    curvature: isFree ? 0.26 : 0.16,
  })

  const color = isFree
    ? d.color || '#6ea8fe'
    : kind === 'process'
      ? '#e0a458'
      : kind === 'branch'
        ? '#4fb3a3'
        : '#6ea8fe'

  const label = (d.label ?? '').trim()
  const width = isFree ? (selected ? 3 : 2.1) : 1.5
  const cardText = (card?.text ?? '').trim()
  const cardY = labelY + (isFree && label ? 26 : 10)

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        interactionWidth={isFree ? 24 : 14}
        markerEnd={markerEnd}
        style={{
          stroke: color,
          strokeWidth: width,
          strokeDasharray: d.dashed ? '7 6' : undefined,
          strokeLinecap: 'round',
          opacity: isFree ? 0.92 : 0.72,
          filter: isFree && selected ? `drop-shadow(0 0 4px ${color})` : undefined,
        }}
      />
      <EdgeLabelRenderer>
        {isFree && label && (
          <div
            className="story-edge-label"
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              ['--edge-color' as string]: color,
            }}
            onDoubleClick={(e) => {
              e.stopPropagation()
              openStoryEdgeEditor(id)
            }}
            title="双击编辑连线"
          >
            {label}
          </div>
        )}
        {cardText && (
          <div
            className="story-edge-card"
            style={{
              transform: `translate(-50%, 0) translate(${labelX}px, ${cardY}px)`,
              ['--edge-color' as string]: color,
            }}
            onDoubleClick={(e) => {
              e.stopPropagation()
              openStoryEdgeEditor(id)
            }}
            title="双击编辑连线卡片"
          >
            <span className="story-edge-card-pin" />
            <div className="story-edge-card-text">{cardText}</div>
          </div>
        )}
      </EdgeLabelRenderer>
    </>
  )
}

export const StoryEdge = memo(StoryEdgeImpl)
