// JSON Canvas 1.0 互操作测试（规范字段校验 + 往返）
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  boardToJsonCanvas,
  canvasTextToHtml,
  htmlToCanvasText,
  isJsonCanvas,
  jsonCanvasToBoard,
} from '../src/utils/jsonCanvas.ts'
import { emptyProject, uid, type Board, type Card, type Link, type Project } from '../src/types.ts'
import { useStore } from '../src/store/index.ts'

function fixture(): { project: Project; board: Board } {
  const project = emptyProject('互操作测试')
  const board: Board = {
    id: 'b1',
    name: '主画布',
    kind: 'period',
    parentId: project.rootId,
    branchId: project.boards[0].branches![0].id,
    order: 0,
    period: {},
    summary: '',
    cards: [
      { id: 'c1', kind: 'text', x: 10.4, y: 20.6, w: 280, h: 160, html: '<div>第一行<br>第二行</div><div>• 列表</div>', color: 'sky', createdAt: 1 },
      { id: 'c2', kind: 'text', entityId: 'e1', x: 400, y: 20, w: 300, h: 180, html: '<p>实体正文</p>', color: 'mint', createdAt: 1 },
      { id: 'c3', kind: 'image', assetId: 'asset1', x: 100, y: 300, w: 240, h: 120, html: '', color: 'paper', createdAt: 1 },
    ],
    links: [
      { id: 'l1', from: 'c1', to: 'c2', label: '支撑', color: '#6ea8fe', strength: 1.5, dashed: true, fromAnchor: { side: 'right', t: 0.5 }, toAnchor: { side: 'left', t: 0.25 } },
      { id: 'l2', from: 'c1', to: 'c3', label: '指向', color: '#e06c75' },
      // 关系当端点的派生线：JSON Canvas 无法表示，导出应跳过
      { id: 'l3', from: 'edge__l1', to: 'c2', label: '派生', color: '#4fb3a3' },
      // 悬空端点：跳过
      { id: 'l4', from: 'c1', to: 'ghost', label: '悬空', color: '#4fb3a3' },
    ],
  }
  project.boards.push(board)
  project.entities.push({ id: 'e1', name: '张三', type: 'person', color: 'rose' })
  return { project, board }
}

function assertValidJsonCanvas(doc: ReturnType<typeof boardToJsonCanvas>) {
  assert.ok(Array.isArray(doc.nodes))
  assert.ok(Array.isArray(doc.edges))
  const ids = new Set<string>()
  for (const n of doc.nodes) {
    assert.equal(typeof n.id, 'string')
    assert.ok(n.id.length > 0)
    ids.add(n.id)
    assert.ok(['text', 'file', 'link', 'group'].includes(n.type))
    for (const k of ['x', 'y', 'width', 'height'] as const) {
      assert.equal(typeof n[k], 'number', `${k} 必填且为数字`)
      assert.ok(Number.isInteger(n[k]), `${k} 应为整数`)
    }
    if (n.type === 'text') assert.equal(typeof n.text, 'string')
  }
  const eids = new Set<string>()
  for (const e of doc.edges) {
    assert.equal(typeof e.id, 'string')
    assert.ok(!eids.has(e.id))
    eids.add(e.id)
    assert.ok(ids.has(e.fromNode), 'fromNode 必须指向存在的节点')
    assert.ok(ids.has(e.toNode), 'toNode 必须指向存在的节点')
    if (e.fromSide) assert.ok(['top', 'right', 'bottom', 'left'].includes(e.fromSide))
    if (e.toSide) assert.ok(['top', 'right', 'bottom', 'left'].includes(e.toSide))
  }
}

test('html ↔ canvas 文本：换行、实体、转义', () => {
  assert.equal(htmlToCanvasText('<div>甲<br>乙</div><div>丙</div>'), '甲\n乙\n丙')
  assert.equal(htmlToCanvasText('<p>A &amp; B</p>'), 'A & B')
  assert.equal(canvasTextToHtml('a<b>\nc'), 'a&lt;b&gt;<br>c')
  assert.equal(htmlToCanvasText(''), '')
})

test('导出：符合 JSON Canvas 1.0 必填字段；实体卡、颜色、扩展字段、跳过派生线与悬空线', () => {
  const { project, board } = fixture()
  const doc = boardToJsonCanvas(board, project)
  assertValidJsonCanvas(doc)
  assert.equal(doc.nodes.length, 3)
  assert.equal(doc.edges.length, 2)
  const n1 = doc.nodes.find((n) => n.id === 'c1')!
  assert.equal(n1.type, 'text')
  assert.equal(n1.x, 10)
  assert.equal(n1.y, 21)
  assert.match(n1.text || '', /第一行\n第二行/)
  assert.equal(n1.color, '#e2ecfb')
  const n2 = doc.nodes.find((n) => n.id === 'c2')!
  assert.ok((n2.text || '').startsWith('**张三**'))
  assert.match(n2.text || '', /实体正文/)
  assert.equal(n2.weave?.entityId, 'e1')
  const n3 = doc.nodes.find((n) => n.id === 'c3')!
  assert.equal(n3.weave?.kind, 'image')
  assert.equal(n3.weave?.assetId, 'asset1')
  const e1 = doc.edges.find((e) => e.id === 'l1')!
  assert.equal(e1.fromSide, 'right')
  assert.equal(e1.toSide, 'left')
  assert.equal(e1.toEnd, 'arrow')
  assert.equal(e1.label, '支撑')
  assert.deepEqual(e1.weave?.fromAnchor, { side: 'right', t: 0.5 })
  assert.equal(e1.weave?.strength, 1.5)
  assert.equal(e1.weave?.dashed, true)
  assert.ok(!doc.edges.some((e) => e.id === 'l3' || e.id === 'l4'))
})

test('导入往返：新 id 不冲突、内容不丢、HTML 转义、锚点/强度/颜色保留', () => {
  const { project, board } = fixture()
  const doc = boardToJsonCanvas(board, project)
  const imported = jsonCanvasToBoard(doc, '从 Obsidian 来')
  assert.equal(imported.name, '从 Obsidian 来')
  assert.equal(imported.cards.length, 3)
  assert.equal(imported.links.length, 2)
  const ids = new Set(imported.cards.map((c) => c.id))
  assert.equal(ids.size, 3)
  assert.ok(!ids.has('c1'))
  const textCard = imported.cards.find((c) => (c.html || '').includes('第一行'))!
  assert.equal(textCard.color, 'sky')
  assert.match(textCard.html, /第一行<br>第二行/)
  const entityCard = imported.cards.find((c) => (c.html || '').includes('张三'))!
  assert.equal(entityCard.color, 'mint')
  const imgCard = imported.cards.find((c) => c.kind === 'image')!
  assert.equal(imgCard.assetId, 'asset1')
  const link = imported.links.find((l) => l.label === '支撑')!
  assert.equal(link.strength, 1.5)
  assert.equal(link.dashed, true)
  assert.equal(link.color, '#6ea8fe')
  assert.deepEqual(link.fromAnchor, { side: 'right', t: 0.5 })
  assert.deepEqual(link.toAnchor, { side: 'left', t: 0.25 })
  assert.ok(ids.has(link.from) && ids.has(link.to))
})

test('导入：外部 .canvas（text/file/link/group + 预设色 + 缺省字段）安全落地', () => {
  const board = jsonCanvasToBoard(
    {
      nodes: [
        { id: 'a', type: 'text', x: 0, y: 0, width: 200, height: 100, text: 'hello <world>', color: '4' },
        { id: 'b', type: 'file', x: 220, y: 0, width: 200, height: 100, file: 'pic.png' },
        { id: 'c', type: 'link', x: 440, y: 0, width: 200, height: 100, url: 'https://example.com' } as any,
        { id: 'd', type: 'group', x: 0, y: 0, width: 500, height: 300, label: '分组' },
      ],
      edges: [
        { id: 'e1', fromNode: 'a', toNode: 'b', fromSide: 'bottom', label: '连' },
        { id: 'e2', fromNode: 'a', toNode: 'missing' },
      ],
    },
    '',
  )
  assert.equal(board.name, '导入的画布')
  assert.equal(board.cards.length, 4)
  assert.equal(board.links.length, 1)
  const a = board.cards.find((c) => c.html.includes('hello'))!
  assert.equal(a.html, 'hello &lt;world&gt;')
  assert.equal(a.w, 200)
  assert.equal(board.cards.find((c) => c.html.includes('pic.png'))!.html, '[文件] pic.png')
  assert.equal(board.cards.find((c) => c.html.includes('example.com'))!.html, '[链接] https://example.com')
  const l = board.links[0]
  assert.deepEqual(l.fromAnchor, { side: 'bottom', t: 0.5 })
  assert.equal(l.label, '连')
  assert.equal(l.strength, 1)
})

test('isJsonCanvas：识别 .canvas 数据，拒绝织项目/数组/空', () => {
  assert.equal(isJsonCanvas({ nodes: [], edges: [] }), true)
  assert.equal(isJsonCanvas({ nodes: [] }), true)
  assert.equal(isJsonCanvas({ version: 3, boards: [] }), false)
  assert.equal(isJsonCanvas({ nodes: [], boards: [] }), false)
  assert.equal(isJsonCanvas([]), false)
  assert.equal(isJsonCanvas(null), false)
  assert.equal(isJsonCanvas({ hello: 1 }), false)
})

test('store.importBoard：挂到根分支末尾并切为当前画布', () => {
  useStore.getState().newProject('blank')
  const board = jsonCanvasToBoard({ nodes: [{ id: 'n', type: 'text', x: 0, y: 0, width: 100, height: 60, text: '导入' }], edges: [] }, '导入测试')
  const root = useStore.getState().project.boards.find((b) => b.kind === 'process')!
  const before = useStore.getState().project.boards.length
  const id = useStore.getState().importBoard(board)
  const st = useStore.getState()
  assert.equal(st.project.boards.length, before + 1)
  const added = st.project.boards.find((b) => b.id === id)!
  assert.equal(added.parentId, root.id)
  assert.equal(added.branchId, root.branches![0].id)
  assert.equal(st.activeBoardId, id)
  assert.equal(st.view, 'canvas')
  // 原 board 对象不被复用（id 被改写进新对象）
  assert.notEqual(added.id, board.id)
})
