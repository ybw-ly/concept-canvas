import {
  storyAddKey,
  storyBoardKey,
  storyBranchKey,
  storyNoteKey,
  type Project,
  type Board,
} from '../types'
import {
  ADD_H,
  ADD_W,
  LABEL_H,
  LABEL_W,
  NODE_H,
  NODE_W,
  buildStoryLayout,
  type TreeNodeLayout,
} from './storyLayout'

export type StoryNodeType = 'storyBoard' | 'storyBranch' | 'storyAdd' | 'storyNote'

export interface StoryNodeSpec {
  id: string
  type: StoryNodeType
  x: number
  y: number
  w: number
  h: number
  /** 对应的 board / branch / note id */
  refId: string
  processId?: string
  /** 过程节点拖动时一起移动的节点 key */
  groupKeys?: string[]
  draggable: boolean
  connectable: boolean
  selectable: boolean
}

export interface StoryEdgeSpec {
  id: string
  source: string
  target: string
  kind: 'process' | 'branch' | 'chain' | 'free'
  label?: string
  color?: string
  dashed?: boolean
  marker?: boolean
  selectable: boolean
}

export interface StoryFlow {
  nodes: StoryNodeSpec[]
  edges: StoryEdgeSpec[]
}

export function buildStoryFlow(
  project: Project,
  root: Board,
  collapsed: Set<string>,
): StoryFlow {
  const layout = buildStoryLayout(project, root, collapsed)
  const positions = project.story?.positions ?? {}
  const nodes: StoryNodeSpec[] = []
  const edges: StoryEdgeSpec[] = []

  const at = (key: string, x: number, y: number) => {
    const p = positions[key]
    return p ? { x: p.x, y: p.y } : { x, y }
  }

  const visit = (node: TreeNodeLayout): string[] => {
    const board = node.board
    const key = storyBoardKey(board.id)
    const p = at(key, node.header.x, node.header.y)
    nodes.push({
      id: key,
      type: 'storyBoard',
      x: p.x,
      y: p.y,
      w: NODE_W,
      h: NODE_H,
      refId: board.id,
      draggable: true,
      connectable: true,
      selectable: true,
    })

    const group: string[] = []

    for (const row of node.rows) {
      const bk = storyBranchKey(row.branch.id)
      const bp = at(bk, row.label.x, row.label.y)
      nodes.push({
        id: bk,
        type: 'storyBranch',
        x: bp.x,
        y: bp.y,
        w: LABEL_W,
        h: LABEL_H,
        refId: row.branch.id,
        processId: board.id,
        draggable: true,
        connectable: false,
        selectable: false,
      })
      group.push(bk)

      edges.push({
        id: `t:${board.id}:${row.branch.id}`,
        source: key,
        target: bk,
        kind: 'process',
        selectable: false,
      })

      row.steps.forEach((step, i) => {
        const childKeys = visit(step)
        group.push(...childKeys)
        const stepKey = storyBoardKey(step.board.id)
        if (i === 0) {
          edges.push({
            id: `t:${row.branch.id}:${step.board.id}`,
            source: bk,
            target: stepKey,
            kind: 'branch',
            marker: true,
            selectable: false,
          })
        } else {
          const prevKey = storyBoardKey(row.steps[i - 1].board.id)
          edges.push({
            id: `t:${row.steps[i - 1].board.id}:${step.board.id}`,
            source: prevKey,
            target: stepKey,
            kind: 'chain',
            marker: true,
            selectable: false,
          })
        }
      })

      const ak = storyAddKey(row.branch.id)
      const ap = at(ak, row.add.x, row.add.y)
      nodes.push({
        id: ak,
        type: 'storyAdd',
        x: ap.x,
        y: ap.y,
        w: ADD_W,
        h: ADD_H,
        refId: row.branch.id,
        processId: board.id,
        draggable: false,
        connectable: false,
        selectable: false,
      })
      group.push(ak)
    }

    if (board.kind === 'process' && group.length) {
      const self = nodes.find((n) => n.id === key)
      if (self) self.groupKeys = group
    }

    return [key, ...group]
  }

  visit(layout.root)

  for (const note of project.story?.notes ?? []) {
    nodes.push({
      id: storyNoteKey(note.id),
      type: 'storyNote',
      x: note.x,
      y: note.y,
      w: note.w,
      h: note.h,
      refId: note.id,
      draggable: true,
      connectable: true,
      selectable: true,
    })
  }

  const nodeIds = new Set(nodes.map((n) => n.id))
  for (const link of project.story?.links ?? []) {
    if (!nodeIds.has(link.from) || !nodeIds.has(link.to)) continue
    edges.push({
      id: `s:${link.id}`,
      source: link.from,
      target: link.to,
      kind: 'free',
      label: link.label,
      color: link.color,
      dashed: link.dashed,
      marker: true,
      selectable: true,
    })
  }

  return { nodes, edges }
}

/** 只有这些字段变化时才需要重建 React Flow 节点/边；卡片文字不在其中 */
export function storyFlowKey(flow: StoryFlow): string {
  const ns = flow.nodes
    .map((n) => `${n.id}:${n.type}:${n.x}:${n.y}:${n.w}:${n.h}:${n.refId}`)
    .join('|')
  const es = flow.edges
    .map(
      (e) =>
        `${e.id}:${e.source}>${e.target}:${e.kind}:${e.label ?? ''}:${e.color ?? ''}:${
          e.dashed ? 1 : 0
        }`,
    )
    .join('|')
  return `${ns}#${es}`
}
