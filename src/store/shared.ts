// store 内部共用的纯函数与快照辅助
import {
  edgeEndpointLinkId,
  emptyStoryBoard,
  flattenBoards,
  isEdgeEndpoint,
  uid,
  type Board,
  type Card,
  type Link,
  type Project,
  type StoryBoardState,
} from '../types'

export function activeBoard(s: { project: Project; activeBoardId: string }): Board | undefined {
  return (
    s.project.boards.find((b) => b.id === s.activeBoardId) ??
    s.project.boards.find((b) => b.kind === 'period') ??
    s.project.boards[0]
  )
}

export function storyOf(p: Project): StoryBoardState {
  if (!p.story) p.story = emptyStoryBoard()
  return p.story
}

/** 关系标签也能作为端点：删掉被引用的连线后，把悬空的“关系的连线”一并清掉 */
export function pruneDanglingEdgeLinks(b: Board) {
  let changed = true
  while (changed) {
    changed = false
    const ids = new Set(b.links.map((l) => l.id))
    b.links = b.links.filter((l) => {
      const ok =
        (!isEdgeEndpoint(l.from) || ids.has(edgeEndpointLinkId(l.from))) &&
        (!isEdgeEndpoint(l.to) || ids.has(edgeEndpointLinkId(l.to)))
      if (!ok) changed = true
      return ok
    })
  }
}

export function snapshot(
  s: { project: Project; activeBoardId: string },
): { boardId: string; cards: Card[]; links: Link[] } | null {
  const b = activeBoard(s)
  if (!b) return null
  return {
    boardId: b.id,
    cards: structuredClone(b.cards),
    links: structuredClone(b.links),
  }
}

export function firstPeriodId(p: Project): string {
  return flattenBoards(p).find((x) => x.board.kind === 'period')?.board.id ?? p.rootId
}

export function cloneCardsAndLinks(src: Board) {
  const map = new Map<string, string>()
  const cards: Card[] = src.cards.map((c) => {
    const nid = uid('card')
    map.set(c.id, nid)
    return { ...structuredClone(c), id: nid, createdAt: Date.now() }
  })
  const links: Link[] = src.links.map((l) => ({
    ...structuredClone(l),
    id: uid('link'),
    from: map.get(l.from) ?? l.from,
    to: map.get(l.to) ?? l.to,
  }))
  return { cards, links }
}

/** 新卡片落点：从 (100,100) 起按 4 列 32px 错开，找第一个不与现有卡片重叠的位置 */
export function findNextCardSpot(board: Board, w = 280, h = 168) {
  let x = 100
  let y = 100
  for (let index = 0; index < 100; index++) {
    x = 100 + (index % 4) * 32
    y = 100 + Math.floor(index / 4) * 32
    const clash = board.cards.some(
      (card) =>
        x < card.x + card.w + 16 &&
        x + w + 16 > card.x &&
        y < card.y + card.h + 16 &&
        y + h + 16 > card.y,
    )
    if (!clash) break
  }
  return { x, y, w, h }
}
