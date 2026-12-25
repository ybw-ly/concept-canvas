import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from 'd3-force'
import type { StoryFlow } from './storyFlow'

interface SimNode extends SimulationNodeDatum {
  id: string
  w: number
  h: number
}

interface SimLink extends SimulationLinkDatum<SimNode> {
  distance: number
  strength: number
}

/**
 * 把故事板上的卡片铺成一张网。
 * - 初始位置放在一个圆上（或按当前位置），再跑一段确定性力导向
 * - 树结构连线、自由连线都作为弹簧；分支和它的「＋段/＋程」之间加一条只用于布局的弱连接
 * - 返回每个节点的左上角坐标，写进 story.positions
 */
export function computeNetworkLayout(
  flow: StoryFlow,
  init: 'circle' | 'current' = 'circle',
): Record<string, { x: number; y: number }> {
  if (!flow.nodes.length) return {}

  const count = flow.nodes.length
  const radius = Math.max(300, count * 32)

  const nodes: SimNode[] = flow.nodes.map((n, i) => {
    const angle = (i / count) * Math.PI * 2
    const currentX = n.x + n.w / 2
    const currentY = n.y + n.h / 2
    // 自由卡片是用户自己摆的，网状布局不移动它们，只作为固定的障碍物
    const pinned = n.id.startsWith('n:')
    const node: SimNode = {
      id: n.id,
      w: n.w,
      h: n.h,
      x: pinned
        ? currentX
        : init === 'current'
          ? currentX
          : Math.cos(angle) * radius,
      y: pinned
        ? currentY
        : init === 'current'
          ? currentY
          : Math.sin(angle) * radius,
    }
    if (pinned) {
      node.fx = node.x
      node.fy = node.y
    }
    return node
  })

  const distances: Record<string, number> = {
    process: 160,
    branch: 200,
    chain: 230,
    free: 280,
  }
  const strengths: Record<string, number> = {
    process: 0.45,
    branch: 0.6,
    chain: 0.5,
    free: 0.3,
  }

  const links: SimLink[] = flow.edges.map((e) => ({
    source: e.source,
    target: e.target,
    distance: distances[e.kind] ?? 250,
    strength: strengths[e.kind] ?? 0.4,
  }))

  // 分支标签和行尾的加号之间没有真实连线，但布局上应该待在一起
  const ids = new Set(flow.nodes.map((n) => n.id))
  for (const n of flow.nodes) {
    if (!n.id.startsWith('add:')) continue
    const branchKey = `br:${n.id.slice(4)}`
    if (ids.has(branchKey)) {
      links.push({
        source: branchKey,
        target: n.id,
        distance: 115,
        strength: 0.25,
      })
    }
  }

  const sim = forceSimulation<SimNode>(nodes)
    .force(
      'link',
      forceLink<SimNode, SimLink>(links)
        .id((d) => d.id)
        .distance((d) => d.distance)
        .strength((d) => d.strength),
    )
    .force(
      'charge',
      forceManyBody<SimNode>().strength(-720).distanceMax(1200),
    )
    .force(
      'collide',
      forceCollide<SimNode>()
        .radius((d) => Math.hypot(d.w, d.h) / 2 + 24)
        .strength(1)
        .iterations(2),
    )
    .force('x', forceX<SimNode>(0).strength(0.06))
    .force('y', forceY<SimNode>(0).strength(0.06))
    .stop()

  for (let i = 0; i < 340; i++) sim.tick()

  const positions: Record<string, { x: number; y: number }> = {}
  for (const n of nodes) {
    if (n.id.startsWith('n:')) continue
    positions[n.id] = {
      x: Math.round((n.x ?? 0) - n.w / 2),
      y: Math.round((n.y ?? 0) - n.h / 2),
    }
  }
  return positions
}
