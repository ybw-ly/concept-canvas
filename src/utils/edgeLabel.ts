import { Position, getBezierPath } from '@xyflow/react'
import { anchorPoint, autoAnchors, type Rect } from './anchors'
import type { Card, Link } from '../types'

function positionOf(side: 'top' | 'bottom' | 'left' | 'right') {
  if (side === 'top') return Position.Top
  if (side === 'bottom') return Position.Bottom
  if (side === 'left') return Position.Left
  return Position.Right
}

/**
 * 连线纸签（关系标签）的中心点，画布坐标。
 * 与 LinkEdge 的几何算法保持一致；端点不是卡片时返回 null。
 */
export function linkLabelPoint(cards: Card[], link: Link) {
  const a = cards.find((c) => c.id === link.from)
  const b = cards.find((c) => c.id === link.to)
  if (!a || !b) return null

  const ra: Rect = { x: a.x, y: a.y, w: a.w, h: a.h }
  const rb: Rect = { x: b.x, y: b.y, w: b.w, h: b.h }
  const auto = autoAnchors(ra, rb)
  const from = link.fromAnchor ?? auto.from
  const to = link.toAnchor ?? auto.to
  const sp = anchorPoint(from, ra)
  const tp = anchorPoint(to, rb)

  const [, labelX, labelY] = getBezierPath({
    sourceX: sp.x,
    sourceY: sp.y,
    sourcePosition: positionOf(from.side),
    targetX: tp.x,
    targetY: tp.y,
    targetPosition: positionOf(to.side),
    curvature: 0.32,
  })
  return { x: labelX, y: labelY }
}
