import { childrenOf, type Board, type Branch, type Project } from '../types'

/** 卡片尺寸（与 CSS 保持一致，布局只算几何） */
export const NODE_W = 190
export const NODE_H = 96

export const LABEL_W = 124
const LABEL_GAP = 12
export const LABEL_H = 26
const CHAIN_GAP = 32
const ROW_GAP = 14
const HEADER_GAP = 20
export const ADD_W = 46
export const ADD_H = 54

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface TreeNodeLayout {
  board: Board
  /** 整块占位：过程会包含下方展开的分支行 */
  rect: Rect
  /** 卡片本身的位置；过程卡片只有一张普通卡大小 */
  header: Rect
  collapsed: boolean
  /** 仅 process：下方的分支行 */
  rows: RowLayout[]
}

export interface RowLayout {
  branch: Branch
  /** 整行的范围（含挂下来的子过程） */
  rect: Rect
  /** 分支名标签，位于左侧标签列 */
  label: Rect
  steps: TreeNodeLayout[]
  /** 行尾的「＋段 / ＋程」 */
  add: Rect
}

export interface TreeLink {
  id: string
  kind: 'spine' | 'label' | 'chain' | 'add'
  d: string
  dashed?: boolean
}

export interface StoryLayout {
  root: TreeNodeLayout
  width: number
  height: number
  links: TreeLink[]
}

interface Size {
  w: number
  h: number
}

export function sortedBranches(board: Board): Branch[] {
  return (board.branches ?? []).slice().sort((a, b) => a.order - b.order)
}

function measure(project: Project, board: Board, collapsed: Set<string>): Size {
  if (board.kind === 'period') return { w: NODE_W, h: NODE_H }
  if (collapsed.has(board.id)) return { w: NODE_W, h: NODE_H }

  const branches = sortedBranches(board)
  if (!branches.length) return { w: NODE_W, h: NODE_H }

  let maxRowW = NODE_W
  let rowsH = 0

  branches.forEach((br, ri) => {
    const steps = childrenOf(project, board.id, br.id)
    let chainW = 0
    let rowH = NODE_H
    steps.forEach((step, i) => {
      const m = measure(project, step, collapsed)
      chainW += m.w + (i ? CHAIN_GAP : 0)
      rowH = Math.max(rowH, m.h)
    })
    chainW += (steps.length ? CHAIN_GAP : 0) + ADD_W

    maxRowW = Math.max(maxRowW, LABEL_W + LABEL_GAP + chainW)
    rowsH += rowH + (ri ? ROW_GAP : 0)
  })

  return { w: maxRowW, h: NODE_H + HEADER_GAP + rowsH }
}

function hline(x1: number, y: number, x2: number) {
  return `M ${x1} ${y} H ${x2}`
}

function place(
  project: Project,
  board: Board,
  x: number,
  y: number,
  collapsed: Set<string>,
  links: TreeLink[],
): TreeNodeLayout {
  const size = measure(project, board, collapsed)
  const node: TreeNodeLayout = {
    board,
    rect: { x, y, w: size.w, h: size.h },
    header: { x, y, w: NODE_W, h: NODE_H },
    collapsed: false,
    rows: [],
  }

  if (board.kind === 'period') return node
  if (collapsed.has(board.id)) {
    node.collapsed = true
    return node
  }

  const branches = sortedBranches(board)
  if (!branches.length) return node

  let rowTop = y + NODE_H + HEADER_GAP
  const labelCenters: number[] = []

  branches.forEach((br) => {
    const steps = childrenOf(project, board.id, br.id)
    const sizes = steps.map((step) => measure(project, step, collapsed))
    const rowH = Math.max(NODE_H, ...sizes.map((s) => s.h))
    const cardCy = rowTop + NODE_H / 2
    const chainX = x + LABEL_W + LABEL_GAP

    const label: Rect = {
      x,
      y: cardCy - LABEL_H / 2,
      w: LABEL_W,
      h: LABEL_H,
    }
    labelCenters.push(cardCy)

    const row: RowLayout = {
      branch: br,
      rect: { x, y: rowTop, w: 0, h: rowH },
      label,
      steps: [],
      add: { x: chainX, y: cardCy - ADD_H / 2, w: ADD_W, h: ADD_H },
    }

    let sx = chainX
    steps.forEach((step) => {
      const child = place(project, step, sx, rowTop, collapsed, links)
      row.steps.push(child)
      sx += child.rect.w + CHAIN_GAP
    })

    // 行尾操作块：sx 已经带上了最后一张卡后面的间距
    const addX = steps.length ? sx : chainX
    row.add = {
      x: addX,
      y: cardCy - ADD_H / 2,
      w: ADD_W,
      h: ADD_H,
    }

    const rowW = addX + ADD_W - x
    row.rect.w = rowW

    if (steps.length) {
      links.push({
        id: `${br.id}:label`,
        kind: 'label',
        d: hline(label.x + LABEL_W, cardCy, row.steps[0].rect.x),
      })
      row.steps.forEach((step, i) => {
        if (i === 0) return
        const prev = row.steps[i - 1]
        links.push({
          id: `${br.id}:${prev.board.id}:${step.board.id}`,
          kind: 'chain',
          d: hline(prev.rect.x + NODE_W, cardCy, step.rect.x),
        })
      })
      const last = row.steps[row.steps.length - 1]
      links.push({
        id: `${br.id}:add`,
        kind: 'add',
        dashed: true,
        d: hline(last.rect.x + NODE_W, cardCy, addX),
      })
    } else {
      links.push({
        id: `${br.id}:add`,
        kind: 'add',
        dashed: true,
        d: hline(label.x + LABEL_W, cardCy, addX),
      })
    }

    node.rows.push(row)
    rowTop += rowH + ROW_GAP
  })

  // 过程头 → 左侧分支标签列的一条总线 + 竖脊
  const hx = x + NODE_W / 2
  const hy = y + NODE_H
  const lx = x + LABEL_W / 2
  const busY = y + NODE_H + HEADER_GAP / 2
  const endY = labelCenters[labelCenters.length - 1]
  links.push({
    id: `${board.id}:spine`,
    kind: 'spine',
    d: `M ${hx} ${hy} V ${busY} H ${lx} V ${endY}`,
  })

  return node
}

export function buildStoryLayout(
  project: Project,
  root: Board,
  collapsed: Set<string>,
): StoryLayout {
  const links: TreeLink[] = []
  const node = place(project, root, 0, 0, collapsed, links)
  return {
    root: node,
    width: node.rect.w,
    height: node.rect.h,
    links,
  }
}
