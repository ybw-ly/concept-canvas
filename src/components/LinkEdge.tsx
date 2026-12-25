import { memo } from 'react'
import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  Position,
  useInternalNode,
  type EdgeProps,
} from '@xyflow/react'
import { useStore } from '../store'
import { anchorPoint, autoAnchors, type Rect } from '../utils/anchors'
import { edgeEndpointId, isEdgeEndpoint, type Anchor } from '../types'

interface LinkData extends Record<string, unknown> {
  label?: string
  color?: string
  dashed?: boolean
  strength?: number
  fromAnchor?: Anchor
  toAnchor?: Anchor
}

function positionOf(side: Anchor['side']) {
  if (side === 'top') return Position.Top
  if (side === 'bottom') return Position.Bottom
  if (side === 'left') return Position.Left
  return Position.Right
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

function LinkEdgeImpl({ id, source, target, data, selected, markerEnd }: EdgeProps) {
  const sNode = useInternalNode(source)
  const tNode = useInternalNode(target)
  const openLinkEditor = useStore((s) => s.openLinkEditor)
  const startLink = useStore((s) => s.startLink)
  // 端点都是卡片时，关系标签本身可以再拉出一条线；关系→关系的链不再继续展开
  const canPull = !isEdgeEndpoint(source) && !isEdgeEndpoint(target)

  if (!sNode || !tNode) return null
  const sr = rectOf(sNode)
  const tr = rectOf(tNode)
  if (!sr.w || !tr.w) return null

  const d = (data ?? {}) as LinkData
  const auto = autoAnchors(sr, tr)
  const from = d.fromAnchor ?? auto.from
  const to = d.toAnchor ?? auto.to

  const sp = anchorPoint(from, sr)
  const tp = anchorPoint(to, tr)
  const [path, labelX, labelY] = getBezierPath({
    sourceX: sp.x,
    sourceY: sp.y,
    sourcePosition: positionOf(from.side),
    targetX: tp.x,
    targetY: tp.y,
    targetPosition: positionOf(to.side),
    curvature: 0.32,
  })

  const color = d.color || '#6ea8fe'
  const label = (d.label ?? '').trim()
  const strength = Math.abs(d.strength ?? 0)
  const width = (selected ? 3 : 2) + Math.min(2, strength * 0.45)
  const tilt =
    ((id.split('').reduce((a, c) => a + c.charCodeAt(0), 0) % 5) - 2) * 0.8

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        interactionWidth={28}
        markerEnd={markerEnd}
        style={{
          stroke: color,
          strokeWidth: width,
          strokeDasharray: d.dashed ? '7 6' : undefined,
          strokeLinecap: 'round',
          filter: selected ? `drop-shadow(0 0 4px ${color})` : undefined,
        }}
      />
      {label && (
        <EdgeLabelRenderer>
          <div
            className="link-tag"
            data-link-id={id}
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px) rotate(${tilt}deg)`,
              ['--tag-c' as string]: color,
            }}
            onPointerDown={(e) => {
              if (!canPull || e.button !== 0) return
              e.stopPropagation()
              startLink(edgeEndpointId(id), undefined, e.clientX, e.clientY)
            }}
            onDoubleClick={(e) => {
              e.stopPropagation()
              openLinkEditor(id)
            }}
            title={canPull ? '拖动纸签拉出新关系；双击编辑' : '双击编辑关系'}
          >
            <span className="link-tag-pin" />
            {label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
}

export const LinkEdge = memo(LinkEdgeImpl)
