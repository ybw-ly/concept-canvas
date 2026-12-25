import { get, set } from 'idb-keyval'
import { emptyStoryBoard, uid, type Board, type Project } from './types'

const KEY_V3 = 'weave:project:v3'
const KEY_V2 = 'weave:project:v2'

function normalize(p: Project): Project {
  p.version = 3
  if (!Array.isArray(p.entities)) p.entities = []
  if (!Array.isArray(p.sources)) p.sources = []
  if (!Array.isArray(p.documentIds)) p.documentIds = []
  if (!p.assets) p.assets = {}
  if (!p.story) p.story = emptyStoryBoard()
  if (!p.story.positions || typeof p.story.positions !== 'object') {
    p.story.positions = {}
  }
  if (!Array.isArray(p.story.notes)) p.story.notes = []
  if (!Array.isArray(p.story.links)) p.story.links = []
  if (!p.story.edgeCards || typeof p.story.edgeCards !== 'object') {
    p.story.edgeCards = {}
  }
  if (p.story.layoutMode !== 'tree' && p.story.layoutMode !== 'network') {
    p.story.layoutMode = 'network'
  }
  if (!p.rootId || !p.boards.some((b) => b.id === p.rootId)) {
    const root = p.boards.find((b) => b.kind === 'process') ?? p.boards[0]
    p.rootId = root?.id ?? ''
  }
  for (const b of p.boards) {
    if (b.kind !== 'process' && b.kind !== 'period') b.kind = 'period'
    if (b.parentId === undefined) b.parentId = null
    if (b.branchId === undefined) b.branchId = null
    if (typeof b.order !== 'number') b.order = 0
    if (b.kind === 'process' && (!b.branches || b.branches.length === 0)) {
      b.branches = [{ id: uid('branch'), name: '主线', order: 0 }]
    }
  }
  // 没有 root 的旧数据，补一个
  if (!p.boards.some((b) => b.id === p.rootId)) {
    const rootId = uid('board')
    const root: Board = {
      id: rootId,
      name: '大进程',
      kind: 'process',
      parentId: null,
      branchId: null,
      order: 0,
      cards: [],
      links: [],
      period: {},
      summary: '',
      branches: [{ id: uid('branch'), name: '主线', order: 0 }],
    }
    p.boards.unshift(root)
    p.rootId = rootId
  }
  return p
}

/** v2：扁平 boards → v3：root process + 每张旧画布作为主线上的一个 period */
export function migrateV2(old: any): Project {
  const now = Date.now()
  const rootId = uid('board')
  const branchId = uid('branch')
  const root: Board = {
    id: rootId,
    name: '大进程',
    kind: 'process',
    parentId: null,
    branchId: null,
    order: 0,
    cards: [],
    links: [],
    period: {},
    summary: '从旧版本升级而来。原来的每张画布现在是主线上的一个时间段。',
    branches: [{ id: branchId, name: '主线', order: 0 }],
  }
  const boards: Board[] = (old.boards ?? []).map((b: any, i: number) => ({
    id: b.id ?? uid('board'),
    name: b.name ?? `画布 ${i + 1}`,
    cards: Array.isArray(b.cards) ? b.cards : [],
    links: Array.isArray(b.links) ? b.links : [],
    kind: 'period' as const,
    parentId: rootId,
    branchId,
    order: i,
    period: {},
    summary: '',
  }))
  return normalize({
    version: 3,
    id: old.id ?? uid('proj'),
    name: old.name ?? '我的概念板',
    boards: [root, ...boards],
    entities: Array.isArray(old.entities) ? old.entities : [],
    rootId,
    assets: old.assets ?? {},
    story: emptyStoryBoard(),
    sources: [],
    documentIds: [],
    createdAt: old.createdAt ?? now,
    updatedAt: now,
  })
}

export async function loadProject(): Promise<Project | null> {
  try {
    const p3 = await get<Project>(KEY_V3)
    if (p3 && p3.version === 3 && Array.isArray(p3.boards)) {
      return normalize(p3)
    }
    const p2 = await get<any>(KEY_V2)
    if (p2 && p2.version === 2 && Array.isArray(p2.boards)) {
      const migrated = migrateV2(p2)
      await set(KEY_V3, migrated)
      return migrated
    }
    return null
  } catch {
    return null
  }
}

export async function saveProject(p: Project): Promise<void> {
  await set(KEY_V3, p)
}
