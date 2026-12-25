// 生成大画布压测笔记：node scripts/make-bench-note.mjs <vaultDir> [cards=500] [links=600]
import fs from 'node:fs'
import path from 'node:path'

const vault = process.argv[2]
const N = Number(process.argv[3] || 500)
const M = Number(process.argv[4] || 600)
if (!vault) {
  console.error('用法: node scripts/make-bench-note.mjs <vaultDir> [cards] [links]')
  process.exit(1)
}
const now = Date.now()
const rootId = 'bench_root'
const periodId = 'bench_period'
const branchId = 'bench_branch'
const cards = []
const links = []
const longText = ('这是一个用于压测的长文本卡片，包含中文、English、数字 1234567890 与标点。' + '<br>').repeat(40)
for (let i = 0; i < N; i++) {
  const col = i % 25
  const row = Math.floor(i / 25)
  cards.push({
    id: `bc_${i}`,
    kind: 'text',
    x: 80 + col * 320,
    y: 80 + row * 220,
    w: 280,
    h: 160,
    html: i % 25 === 0 ? longText : `<div>压测卡片 ${i}</div><div>关键词 bench-${i % 37}</div>`,
    color: ['paper', 'sky', 'mint', 'rose', 'sand'][i % 5],
    createdAt: now,
  })
}
for (let j = 0; j < M; j++) {
  const from = j % N
  const to = (j * 7 + 13) % N
  if (from === to) continue
  links.push({
    id: `bl_${j}`,
    from: `bc_${from}`,
    to: `bc_${to}`,
    label: j % 3 === 0 ? `关系 ${j}` : '',
    color: ['#6ea8fe', '#8b7cf6', '#4fb3a3', '#e0a458', '#e06c75'][j % 5],
    strength: 1,
  })
}
const project = {
  version: 3,
  id: 'bench_proj',
  name: `压测 ${N} 卡`,
  rootId,
  boards: [
    { id: rootId, name: '压测根', kind: 'process', parentId: null, branchId: null, order: 0, cards: [], links: [], period: {}, summary: '', branches: [{ id: branchId, name: '主线', order: 0 }] },
    { id: periodId, name: `压测画布 ${N} 卡`, kind: 'period', parentId: rootId, branchId, order: 0, cards, links, period: {}, summary: '' },
  ],
  entities: [],
  assets: {},
  story: { positions: {}, notes: [], links: [], edgeCards: {}, layoutMode: 'network' },
  sources: [],
  documentIds: [],
  createdAt: now,
  updatedAt: now,
}
fs.mkdirSync(path.join(vault, '压测'), { recursive: true })
const file = path.join(vault, '压测', 'bench.weave.json')
fs.writeFileSync(file, JSON.stringify(project), 'utf8')
const size = fs.statSync(file).size
console.log(JSON.stringify({ file, cards: cards.length, links: links.length, sizeKB: Math.round(size / 1024) }))
