// 织 store 行为回归（重构 slices 前后必须逐条一致）
import test from 'node:test'
import assert from 'node:assert/strict'
import { useStore } from '../src/store/index.ts'
import type { Board, Card, Link } from '../src/types.ts'

const S = () => useStore.getState()
const boards = () => S().project.boards
const root = () => boards().find((b) => b.kind === 'process')!
const period = () => boards().find((b) => b.kind === 'period')!

function card(over: Partial<Card> = {}): Card {
  return { id: 'c_' + Math.random().toString(36).slice(2, 8), kind: 'text', x: 0, y: 0, w: 280, h: 160, html: '卡', color: 'paper', createdAt: 1, ...over }
}
function link(from: string, to: string, over: Partial<Link> = {}): Link {
  return { id: 'l_' + Math.random().toString(36).slice(2, 8), from, to, label: '', color: '#6ea8fe', strength: 1, ...over }
}

test('hydrate：补齐 story 字段、选中第一个 period、按 sources 决定视图', () => {
  S().newProject('blank')
  const p = structuredClone(S().project)
  delete (p as any).story
  p.sources = [{ id: 's1', cardIds: [], quote: 'x', note: '', page: 1, documentId: undefined, createdAt: 1 } as any]
  const firstPeriod = p.boards.find((b) => b.kind === 'period')!
  S().hydrate(p)
  const st = S()
  assert.equal(st.ready, true)
  assert.equal(st.activeBoardId, firstPeriod.id)
  assert.equal(st.view, 'study')
  assert.deepEqual(st.project.story.positions, {})
  assert.equal(st.project.story.layoutMode, 'network')
  assert.equal(st.past.length, 0)
  assert.equal(st.future.length, 0)
})

test('newProject 模板：blank 生成根 + 第一段，investigation 生成三分支', () => {
  S().newProject('blank')
  assert.equal(boards().length, 2)
  assert.equal(boards().filter((b) => b.kind === 'period').length, 1)
  assert.equal(S().libraryFile, null)

  S().newProject('investigation')
  const r = root()
  assert.equal(r.branches?.length, 3)
  assert.equal(boards().filter((b) => b.kind === 'period').length, 3)
  assert.equal(S().activeBoardId, period().id)
})

test('addCard / updateCard / undo / redo：按画布记录历史', () => {
  S().newProject('blank')
  const c = card({ id: 'c1' })
  S().addCard(c)
  assert.equal(period().cards.length, 1)
  assert.equal(S().past.length, 1)
  S().updateCard('c1', { html: '改过' })
  assert.equal(period().cards[0].html, '改过')
  S().undo()
  assert.equal(period().cards.length, 0) // addCard 之前的历史 = 空画布
  assert.equal(S().past.length, 0)
  assert.equal(S().future.length, 1)
  S().redo()
  assert.equal(period().cards[0].html, '改过')
  assert.equal(S().future.length, 0)
})

test('addCardFromSource / Document：自动错开位置，不重叠已有卡片', () => {
  S().newProject('blank')
  S().addSources([{ id: 's1', quote: '引文', note: '', page: 2, createdAt: 1 } as any])
  const id1 = S().addCardFromSource('s1')!
  assert.ok(id1)
  const c1 = period().cards.find((c) => c.id === id1)!
  const id2 = S().addCardFromDocument({ documentId: 'd1', page: 3, quote: 'q' })!
  const c2 = period().cards.find((c) => c.id === id2)!
  assert.notDeepEqual([c1.x, c1.y], [c2.x, c2.y])
  assert.deepEqual(c2.documentRefs, [{ documentId: 'd1', page: 3, quote: 'q' }])
  assert.ok(S().project.documentIds.includes('d1'))
  assert.equal(S().addCardFromSource('nope'), null)
})

test('deleteCards：删卡同时删连线，并级联清掉指向已删连线的关系端点线', () => {
  S().newProject('blank')
  const a = card({ id: 'a' }), b = card({ id: 'b' })
  S().addCard(a); S().addCard(b)
  const l1 = link('a', 'b', { id: 'l1' })
  S().addLink(l1)
  const edge = link('edge__l1', 'b', { id: 'l2' })
  S().addLink(edge)
  assert.equal(period().links.length, 2)
  S().deleteCards(['a'])
  assert.equal(period().cards.length, 1)
  assert.equal(period().links.length, 0)
})

test('duplicateCards：只复制选中卡之间的连线，坐标错开 28', () => {
  S().newProject('blank')
  const a = card({ id: 'a', x: 10, y: 20 }), b = card({ id: 'b', x: 50, y: 60 }), c = card({ id: 'c', x: 90, y: 90 })
  S().addCard(a); S().addCard(b); S().addCard(c)
  S().addLink(link('a', 'b', { id: 'l1' }))
  S().addLink(link('b', 'c', { id: 'l2' }))
  const created = S().duplicateCards(['a', 'b'])
  assert.equal(created.length, 2)
  assert.equal(period().cards.length, 5)
  const na = period().cards.find((x) => x.id === created[0])!
  assert.deepEqual([na.x, na.y], [38, 48])
  assert.equal(period().links.length, 3) // 原 2 + 复制出的 a-b 一条
})

test('deleteBoard：级联删子树、故事线连线/位置/边卡，activeBoard 回根', () => {
  S().newProject('investigation')
  const r = root()
  const br = r.branches![0]
  const p1 = boards().find((b) => b.parentId === r.id && b.branchId === br.id && b.order === 0)!
  const p2id = S().addPeriod(r.id, br.id)!
  const p2 = boards().find((b) => b.id === p2id)!
  S().addStoryLink(`b:${p1.id}`, `b:${p2.id}`)
  S().updateStoryEdgeCard(`s:${S().project.story.links[0].id}`, { text: '关系' })
  S().setStoryPositions({ [`b:${p1.id}`]: { x: 1, y: 2 }, [`br:${br.id}`]: { x: 3, y: 4 } })
  S().setActiveBoard(p1.id)
  S().deleteBoard(p1.id)
  assert.equal(S().activeBoardId, r.id)
  assert.equal(boards().some((b) => b.id === p1.id), false)
  assert.equal(S().project.story.links.length, 0)
  assert.deepEqual(S().project.story.edgeCards, {})
  assert.equal(S().project.story.positions[`b:${p1.id}`], undefined)
  assert.deepEqual(S().project.story.positions[`br:${br.id}`], { x: 3, y: 4 }) // 根分支仍存在，位置保留
  // 根节点不可删
  S().deleteBoard(r.id)
  assert.ok(boards().some((b) => b.id === r.id))
})

test('entities：创建去重、删实体清卡片引用、linkTermToEntity 合并别名', () => {
  S().newProject('blank')
  const id1 = S().createEntity('码头', 'place')
  const id2 = S().createEntity('码头', 'place')
  assert.equal(id1, id2)
  const cid = S().addEntityCard(id1, 300, 200)!
  assert.equal(period().cards.find((c) => c.id === cid)!.entityId, id1)
  const tid = S().linkTermToEntity({ id: 't1', source: 'Dock', target: '码头', type: 'place', note: '', createdAt: 1, updatedAt: 1 })
  assert.equal(tid, id1)
  assert.deepEqual(S().project.entities.find((e) => e.id === id1)!.aliases, ['Dock'])
  S().openEntityPanel(id1)
  S().deleteEntity(id1)
  assert.equal(S().entityPanelId, null)
  assert.equal(period().cards.find((c) => c.id === cid)!.entityId, undefined)
})

test('story：便签/连线/边卡删除级联、连边去重', () => {
  S().newProject('blank')
  S().addStoryNote({ id: 'n1', kind: 'text', text: '便签', x: 0, y: 0, w: 100, h: 60, color: 'paper' } as any)
  S().addStoryNote({ id: 'n2', kind: 'text', text: '便签2', x: 10, y: 0, w: 100, h: 60, color: 'paper' } as any)
  const lid = S().addStoryLink('n:n1', 'n:n2')!
  assert.ok(lid)
  assert.equal(S().addStoryLink('n:n2', 'n:n1'), null) // 双向去重
  S().updateStoryEdgeCard(`s:${lid}`, { text: '边注' })
  assert.equal(S().project.story.edgeCards[`s:${lid}`].text, '边注')
  S().deleteStoryNotes(['n1'])
  assert.equal(S().project.story.notes.length, 1)
  assert.equal(S().project.story.links.length, 0)
  assert.deepEqual(S().project.story.edgeCards, {})
})

test('addLink：自连拒绝；deleteLinks 清悬空边端点线', () => {
  S().newProject('blank')
  S().addCard(card({ id: 'a' }))
  S().addCard(card({ id: 'b' }))
  S().addLink(link('a', 'a', { id: 'self' }))
  assert.equal(period().links.length, 0)
  S().addLink(link('a', 'b', { id: 'l1' }))
  S().addLink(link('edge__l1', 'b', { id: 'l2' }))
  S().deleteLinks(['l1'])
  assert.equal(period().links.length, 0)
})

test('pushHistory 上限 60；toggleCardSource 先去重再保留', () => {
  S().newProject('blank')
  for (let i = 0; i < 65; i++) S().pushHistory()
  assert.equal(S().past.length, 60)
  S().addSources([{ id: 's1', quote: 'q', note: '', page: 1, createdAt: 1 } as any])
  S().addCard(card({ id: 'a' }))
  S().toggleCardSource('a', 's1')
  assert.deepEqual(period().cards.find((c) => c.id === 'a')!.sourceIds, ['s1'])
  S().toggleCardSource('a', 's1')
  assert.equal(period().cards.find((c) => c.id === 'a')!.sourceIds, undefined)
})
