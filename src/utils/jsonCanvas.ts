// JSON Canvas 1.0 互操作（https://jsoncanvas.org/spec/1.0/ ，MIT 开放格式）
// 单张织画布 ↔ 一个 .canvas 文档；织自己的语义（实体、强度、锚点）放在扩展字段 weave 里，
// 标准字段保持规范必填项齐全，Obsidian Canvas 等工具可直接打开。
import {
  LINK_COLORS,
  CARD_TONES,
  isEdgeEndpoint,
  toneOf,
  uid,
  type Anchor,
  type Board,
  type Card,
  type Link,
  type Project,
} from '../types'

export type JsonCanvasColor = string

export interface JsonCanvasNode {
  id: string
  type: 'text' | 'file' | 'link' | 'group'
  x: number
  y: number
  width: number
  height: number
  color?: JsonCanvasColor
  text?: string
  file?: string
  subpath?: string
  url?: string
  label?: string
  weave?: {
    kind?: Card['kind']
    entityId?: string
    tone?: string
    assetId?: string
    sourceIds?: string[]
    documentRefs?: Card['documentRefs']
  }
}

export interface JsonCanvasEdge {
  id: string
  fromNode: string
  fromSide?: 'top' | 'right' | 'bottom' | 'left'
  fromEnd?: 'none' | 'arrow'
  toNode: string
  toSide?: 'top' | 'right' | 'bottom' | 'left'
  toEnd?: 'none' | 'arrow'
  color?: JsonCanvasColor
  label?: string
  weave?: {
    strength?: number
    dashed?: boolean
    fromAnchor?: Anchor
    toAnchor?: Anchor
  }
}

export interface JsonCanvasDoc {
  nodes: JsonCanvasNode[]
  edges: JsonCanvasEdge[]
}

const SIDES = new Set(['top', 'right', 'bottom', 'left'])
const TONE_IDS = new Set(CARD_TONES.map((t) => t.id))

function decodeEntities(s: string) {
  return s
    .replace(/&nbsp;?/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
}

/** 织的卡片 HTML → JSON Canvas 的 Markdown 纯文本（保留换行与简易列表） */
export function htmlToCanvasText(html: string | undefined): string {
  if (!html) return ''
  const text = String(html)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n- ')
    .replace(/<\/(div|p|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
  return decodeEntities(text)
    .split('\n')
    .map((ln) => ln.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function escapeHtml(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** JSON Canvas 文本 → 织卡片 HTML（转义 + 换行 <br>） */
export function canvasTextToHtml(text: string | undefined): string {
  if (!text) return ''
  return escapeHtml(String(text)).replace(/\r?\n/g, '<br>')
}

function toneBgOf(card: Card): string {
  return toneOf(card).bg
}

function nearestTone(cardColor: unknown, nodeColor: unknown): string {
  if (typeof cardColor === 'string' && TONE_IDS.has(cardColor)) return cardColor
  if (typeof nodeColor === 'string') {
    const hit = CARD_TONES.find((t) => t.bg.toLowerCase() === nodeColor.toLowerCase())
    if (hit) return hit.id
  }
  return 'paper'
}

function sideOf(a: Anchor | undefined) {
  return a && SIDES.has(a.side) ? a.side : undefined
}

/** 织画布 → JSON Canvas 文档（实体卡写成 **实体名** + 正文；图片卡为文字占位并带 weave 元数据） */
export function boardToJsonCanvas(board: Board, project: Project): JsonCanvasDoc {
  const entMap = new Map((project.entities ?? []).map((e) => [e.id, e]))
  const cardIds = new Set(board.cards.map((c) => c.id))
  const nodes: JsonCanvasNode[] = board.cards.map((c) => {
    const ent = c.entityId ? entMap.get(c.entityId) : undefined
    const body = htmlToCanvasText(c.html)
    let text: string
    if (c.kind === 'image') {
      text = body || '[图片卡片]'
    } else if (ent) {
      text = body ? `**${ent.name}**\n${body}` : `**${ent.name}**`
    } else {
      text = body || '（空白卡片）'
    }
    const node: JsonCanvasNode = {
      id: c.id,
      type: 'text',
      x: Math.round(c.x),
      y: Math.round(c.y),
      width: Math.round(c.w),
      height: Math.round(c.h),
      color: toneBgOf(c),
      text,
      weave: {
        kind: c.kind,
        entityId: c.entityId,
        tone: c.color,
        assetId: c.assetId,
        sourceIds: c.sourceIds?.length ? c.sourceIds : undefined,
        documentRefs: c.documentRefs?.length ? c.documentRefs : undefined,
      },
    }
    return node
  })

  const edges: JsonCanvasEdge[] = []
  for (const l of board.links) {
    // JSON Canvas 边只能连 node；织的“关系当端点”派生线无法映射，跳过
    if (isEdgeEndpoint(l.from) || isEdgeEndpoint(l.to)) continue
    if (!cardIds.has(l.from) || !cardIds.has(l.to)) continue
    const edge: JsonCanvasEdge = {
      id: l.id,
      fromNode: l.from,
      toNode: l.to,
      fromEnd: 'none',
      toEnd: 'arrow',
      color: l.color || LINK_COLORS[0],
      label: l.label || undefined,
      weave: {
        strength: l.strength,
        dashed: l.dashed,
        fromAnchor: l.fromAnchor,
        toAnchor: l.toAnchor,
      },
    }
    const fs = sideOf(l.fromAnchor)
    const ts = sideOf(l.toAnchor)
    if (fs) edge.fromSide = fs
    if (ts) edge.toSide = ts
    edges.push(edge)
  }

  return { nodes, edges }
}

/** 检测一份 JSON 是否是 JSON Canvas（而不是织项目 / 其它） */
export function isJsonCanvas(value: unknown): value is JsonCanvasDoc {
  if (!value || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  if (Array.isArray(v.boards)) return false
  return Array.isArray(v.nodes) || Array.isArray(v.edges)
}

/** JSON Canvas 文档 → 新的织画布（所有 id 重新生成，避免与现有项目冲突） */
export function jsonCanvasToBoard(doc: JsonCanvasDoc, name = '导入的画布'): Board {
  const idMap = new Map<string, string>()
  const cards: Card[] = []
  for (const n of Array.isArray(doc.nodes) ? doc.nodes : []) {
    if (!n || typeof n !== 'object' || typeof n.id !== 'string') continue
    const w = n.weave || {}
    let text = ''
    if (n.type === 'text') text = n.text || ''
    else if (n.type === 'file') text = `[文件] ${n.file || ''}${n.subpath || ''}`.trim()
    else if (n.type === 'link') text = `[链接] ${(n as { url?: string }).url || ''}`.trim()
    else if (n.type === 'group') text = `[分组] ${n.label || ''}`.trim()
    const cid = uid('card')
    idMap.set(n.id, cid)
    cards.push({
      id: cid,
      kind: w.kind === 'image' ? 'image' : 'text',
      entityId: w.entityId,
      x: Math.round(Number(n.x) || 0),
      y: Math.round(Number(n.y) || 0),
      w: Math.max(40, Math.round(Number(n.width) || 280)),
      h: Math.max(40, Math.round(Number(n.height) || 160)),
      html: canvasTextToHtml(text),
      color: nearestTone(w.tone, n.color),
      assetId: w.assetId,
      sourceIds: Array.isArray(w.sourceIds) ? w.sourceIds : undefined,
      documentRefs: Array.isArray(w.documentRefs) ? w.documentRefs : undefined,
      createdAt: Date.now(),
    })
  }
  const links: Link[] = []
  for (const e of Array.isArray(doc.edges) ? doc.edges : []) {
    if (!e || typeof e !== 'object') continue
    const from = idMap.get(e.fromNode)
    const to = idMap.get(e.toNode)
    if (!from || !to || from === to) continue
    const w = e.weave || {}
    const link: Link = {
      id: uid('link'),
      from,
      to,
      label: typeof e.label === 'string' ? e.label : '',
      color: typeof e.color === 'string' && e.color ? e.color : LINK_COLORS[0],
      strength: typeof w.strength === 'number' ? w.strength : 1,
      dashed: typeof w.dashed === 'boolean' ? w.dashed : undefined,
      fromAnchor: w.fromAnchor ?? (SIDES.has(e.fromSide || '') ? { side: e.fromSide as Anchor['side'], t: 0.5 } : undefined),
      toAnchor: w.toAnchor ?? (SIDES.has(e.toSide || '') ? { side: e.toSide as Anchor['side'], t: 0.5 } : undefined),
    }
    links.push(link)
  }
  return {
    id: uid('board'),
    name: name || '导入的画布',
    kind: 'period',
    parentId: null,
    branchId: null,
    order: 0,
    cards,
    links,
    period: {},
    summary: '',
  }
}
