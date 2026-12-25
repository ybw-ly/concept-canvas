import {
  emptyProject,
  uid,
  type Board,
  type Branch,
  type Card,
  type Entity,
  type Link,
  type Project,
} from './types'

const now = Date.now()

function ec(
  entityId: string,
  x: number,
  y: number,
  note: string,
  color = 'paper',
): Card {
  return {
    id: uid('card'),
    kind: 'text',
    entityId,
    x,
    y,
    w: 300,
    h: 165,
    html: `<div>${note}</div>`,
    color,
    createdAt: now,
  }
}

function lk(
  from: Card,
  to: Card,
  label: string,
  color: string,
  strength = 0,
): Link {
  return {
    id: uid('link'),
    from: from.id,
    to: to.id,
    label,
    color,
    strength,
  }
}

interface BoardOpts {
  id?: string
  name: string
  kind: 'period' | 'process'
  parentId: string
  branchId: string
  order: number
  period?: { start?: string; end?: string; label?: string }
  summary?: string
  cards?: Card[]
  links?: Link[]
  branches?: Branch[]
}

function mkBoard(o: BoardOpts): Board {
  return {
    id: o.id ?? uid('board'),
    name: o.name,
    kind: o.kind,
    parentId: o.parentId,
    branchId: o.branchId,
    order: o.order,
    cards: o.cards ?? [],
    links: o.links ?? [],
    period: o.period ?? {},
    summary: o.summary ?? '',
    ...(o.kind === 'process' ? { branches: o.branches ?? [] } : {}),
  }
}

export function createStarterProject(): Project {
  const p = emptyProject('A 与 B 的五年')
  p.name = 'A 与 B 的五年'

  // ---- 全局实体 ----
  const entA: Entity = { id: uid('ent'), name: 'A 公司', type: 'org', color: '#4fb3a3' }
  const entB: Entity = { id: uid('ent'), name: 'B 公司', type: 'org', color: '#6ea8fe' }
  const entC: Entity = { id: uid('ent'), name: 'C 公司', type: 'org', color: '#e0a458' }
  const entLi: Entity = { id: uid('ent'), name: '李维', type: 'person', color: '#e06c75' }
  p.entities = [entA, entB, entC, entLi]

  const root = p.boards[0]
  root.name = 'A 公司与 B 公司的五年'
  root.period = { start: '2020', end: '2025', label: '2020–2025' }
  root.summary =
    '一个行业龙头与一家中型厂商，从合作、收购到竞争。中间那条收购之路，还有一个没有走通的分支。'
  const mainBranch = root.branches![0].id

  // ---- 合作期 ----
  const a1 = ec(entA.id, 120, 120, '行业龙头，与 B 长期合作。', 'sky')
  const b1 = ec(entB.id, 560, 120, '中型厂商，依赖 A 的渠道。', 'mint')
  const c1 = ec(entC.id, 340, 420, 'B 的原材料供应商。', 'sand')
  const cooperation = mkBoard({
    name: '合作期',
    kind: 'period',
    parentId: root.id,
    branchId: mainBranch,
    order: 0,
    period: { start: '2020', end: '2021', label: '2020–2021' },
    summary: 'A 与 B 稳定合作，C 给 B 供货。',
    cards: [a1, b1, c1],
    links: [lk(a1, b1, '合作', '#6ea8fe', 2), lk(b1, c1, '供应', '#4fb3a3', 1)],
  })

  // ---- 并购过程（含分支）----
  const procMain: Branch = { id: uid('branch'), name: '主线：收购成功', order: 0 }
  const procAlt: Branch = { id: uid('branch'), name: '分支：谈崩', order: 1 }
  const pa = ec(entA.id, 160, 140, '发起收购，想拿下 B 的产能。', 'sky')
  const pb = ec(entB.id, 600, 140, '面临被收购，管理层意见分裂。', 'mint')
  const merger = mkBoard({
    name: '并购过程',
    kind: 'process',
    parentId: root.id,
    branchId: mainBranch,
    order: 1,
    period: { start: '2021', end: '2022', label: '2021–2022' },
    summary: 'A 想收购 B。谈判、签约、整合，以及另一条没有走通的路。',
    cards: [pa, pb],
    links: [lk(pa, pb, '博弈', '#e0a458', 0)],
    branches: [procMain, procAlt],
  })

  // 主线一：谈判
  const a2 = ec(entA.id, 100, 110, '希望以现金加股权收购 B。', 'sky')
  const b2 = ec(entB.id, 520, 110, '担心失去控制权，开始拖延。', 'mint')
  const c2 = ec(entC.id, 100, 390, '担心供应合同被重谈。', 'sand')
  const li2 = ec(entLi.id, 520, 390, 'A 派来的谈判负责人。', 'rose')
  const talk = mkBoard({
    name: '谈判',
    kind: 'period',
    parentId: merger.id,
    branchId: procMain.id,
    order: 0,
    period: { label: '2021 Q1' },
    summary: 'A 与 B 开始谈收购，C 和李维都进入牌桌。',
    cards: [a2, b2, c2, li2],
    links: [
      lk(a2, b2, '谈判', '#e0a458', 0),
      lk(b2, c2, '供应', '#4fb3a3', 1),
      lk(li2, a2, '任职于', '#e06c75', 1),
    ],
  })

  // 主线二：签约
  const a3 = ec(entA.id, 140, 120, '收购方。', 'sky')
  const b3 = ec(entB.id, 580, 120, '接受收购，保留品牌。', 'mint')
  const sign = mkBoard({
    name: '签约',
    kind: 'period',
    parentId: merger.id,
    branchId: procMain.id,
    order: 1,
    period: { label: '2021 Q2' },
    summary: '收购协议签署，A 成为 B 的母公司。',
    cards: [a3, b3],
    links: [lk(a3, b3, '收购', '#e0a458', 3)],
  })

  // 主线三：整合
  const a4 = ec(entA.id, 120, 120, '母公司。', 'sky')
  const b4 = ec(entB.id, 560, 120, '子公司，产线并入 A。', 'mint')
  const li4 = ec(entLi.id, 120, 400, '被派去接管整合。', 'rose')
  const integrate = mkBoard({
    name: '整合',
    kind: 'period',
    parentId: merger.id,
    branchId: procMain.id,
    order: 2,
    period: { label: '2021 Q3–2022' },
    summary: 'A 完成对 B 的整合，李维负责接管。',
    cards: [a4, b4, li4],
    links: [
      lk(a4, b4, '控制', '#e0a458', 3),
      lk(li4, b4, '接管整合', '#e06c75', 2),
    ],
  })

  // 分支一：谈判破裂
  const a5 = ec(entA.id, 100, 110, '收购失败，转而自建产能。', 'sky')
  const b5 = ec(entB.id, 520, 110, '拒绝收购。', 'mint')
  const c5 = ec(entC.id, 100, 390, '与 B 签了独家供应。', 'sand')
  const breakup = mkBoard({
    name: '谈判破裂',
    kind: 'period',
    parentId: merger.id,
    branchId: procAlt.id,
    order: 0,
    period: { label: '2021 Q2' },
    summary: '双方谈崩，A 与 B 转为对立，C 站到 B 这边。',
    cards: [a5, b5, c5],
    links: [
      lk(a5, b5, '对立', '#e06c75', -2),
      lk(b5, c5, '结盟', '#4fb3a3', 2),
    ],
  })

  // 分支二：独立发展
  const a6 = ec(entA.id, 100, 110, '成为 B 的直接竞争对手。', 'sky')
  const b6 = ec(entB.id, 520, 110, '独立发展，和 C 结盟。', 'mint')
  const c6 = ec(entC.id, 100, 390, '从供应商变成盟友。', 'sand')
  const independent = mkBoard({
    name: '独立发展',
    kind: 'period',
    parentId: merger.id,
    branchId: procAlt.id,
    order: 1,
    period: { label: '2021 Q3–' },
    summary: 'B 独立发展，与 C 结盟，和 A 正面竞争。',
    cards: [a6, b6, c6],
    links: [
      lk(a6, b6, '竞争', '#e06c75', -2),
      lk(b6, c6, '结盟', '#4fb3a3', 2),
    ],
  })

  // ---- 竞争期 ----
  const a7 = ec(entA.id, 140, 120, '剥离了原 B 的业务，正面竞争。', 'sky')
  const b7 = ec(entB.id, 580, 120, '独立后抢走了 A 的中端市场。', 'mint')
  const competition = mkBoard({
    name: '竞争期',
    kind: 'period',
    parentId: root.id,
    branchId: mainBranch,
    order: 2,
    period: { start: '2022', end: '2025', label: '2022–2025' },
    summary: 'A 与 B 从合作伙伴变成竞争对手。',
    cards: [a7, b7],
    links: [lk(a7, b7, '竞争', '#e06c75', -2)],
  })

  p.boards.push(
    cooperation,
    merger,
    talk,
    sign,
    integrate,
    breakup,
    independent,
    competition,
  )
  return p
}
