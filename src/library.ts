import { migrateV2 } from './db'
import type { Project } from './types'

export interface LibraryItem {
  file: string
  name: string
  id: string
  boards: number
  entities: number
  updatedAt: number
  size: number
}

export interface LibraryInfo {
  root: string
  version: number
  count: number
}

export type LibrarySearchMatchType =
  | 'note'
  | 'board'
  | 'card'
  | 'entity'
  | 'link'
  | 'story'

export interface LibrarySearchMatch {
  type: LibrarySearchMatchType
  /** 卡片 / 实体 / 关系 / 画布 / 故事卡片 id */
  id?: string
  boardId?: string
  boardName?: string
  kind?: string
  title: string
  snippet: string
}

export interface LibrarySearchItem {
  file: string
  name: string
  updatedAt: number
  count?: number
  matches: LibrarySearchMatch[]
}

export interface LibrarySearchResult {
  query: string
  total: number
  items: LibrarySearchItem[]
  tookMs?: number
}

const API = '/api/library'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, init)
  if (!res.ok) {
    let msg = `HTTP ${res.status}`
    try {
      const body = await res.json()
      if (body?.error) msg = body.error
    } catch {}
    throw new Error(msg)
  }
  return (await res.json()) as T
}

export function normalizeProject(parsed: any): Project {
  let p: Project
  if (parsed?.version === 3 && Array.isArray(parsed.boards)) {
    p = parsed as Project
  } else if (parsed?.version === 2 && Array.isArray(parsed.boards)) {
    p = migrateV2(parsed)
  } else {
    throw new Error('不是有效的「织」项目文件')
  }
  if (!p.assets) p.assets = {}
  if (!Array.isArray(p.sources)) p.sources = []
  if (!Array.isArray(p.documentIds)) p.documentIds = []
  if (!p.story) {
    p.story = {
      positions: {},
      notes: [],
      links: [],
      edgeCards: {},
      layoutMode: 'network',
    }
  }
  return p
}

export async function libraryInfo(): Promise<LibraryInfo | null> {
  try {
    return await request<LibraryInfo>('/info')
  } catch {
    return null
  }
}

export async function listLibrary(): Promise<LibraryItem[]> {
  const data = await request<{ items: LibraryItem[] }>('')
  return Array.isArray(data.items) ? data.items : []
}

/** 关键词全局搜索：扫整个笔记库的卡片、实体、关系、画布与故事线 */
export async function searchLibrary(query: string): Promise<LibrarySearchResult> {
  return request<LibrarySearchResult>(`/search?q=${encodeURIComponent(query)}`)
}

const revisions = new Map<string, string>()
const pendingWrites = new Map<string, Promise<void>>()

export async function readLibraryFile(file: string): Promise<Project> {
  await pendingWrites.get(file)
  const res = await fetch(API + '/file?file=' + encodeURIComponent(file), {cache: 'no-store'})
  if (!res.ok) throw new Error('无法打开笔记')
  const project = normalizeProject(await res.json())
  const version = res.headers.get('X-Weave-Revision')
  if (version) revisions.set(file, version)
  return project
}

export async function saveLibraryFile(
  file: string,
  project: Project,
): Promise<void> {
  const write = (pendingWrites.get(file) ?? Promise.resolve()).then(async () => {
    const saved = await request<{revision:string}>('/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ file, project, expectedRevision: revisions.get(file) ?? null }),
    })
    if (saved.revision) revisions.set(file, saved.revision)
  })
  pendingWrites.set(file, write)
  try { await write } finally {
    if (pendingWrites.get(file) === write) pendingWrites.delete(file)
  }
}

export async function deleteLibraryFile(file: string): Promise<void> {
  await pendingWrites.get(file)
  await request('/delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ file, expectedRevision: revisions.get(file) }),
  })
  revisions.delete(file)
}

export async function bundleLibrary(files?: string[]): Promise<any> {
  return request('/bundle', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(files?.length ? { files } : {}),
  })
}

export function libraryDownloadUrl(file: string): string {
  return `${API}/download?file=${encodeURIComponent(file)}`
}

/** 把项目名变成安全的库文件名 */
export function projectFileName(name: string): string {
  const base = String(name || '')
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
  return `${base || '未命名笔记'}.weave.json`
}

/** 同名时生成 -2 / -3 …，避免覆盖 */
export function uniqueFileName(base: string, existing: string[]): string {
  const set = new Set(existing)
  if (!set.has(base)) return base
  const stem = base.replace(/\.weave\.json$/i, '')
  for (let i = 2; i < 1000; i++) {
    const candidate = `${stem}-${i}.weave.json`
    if (!set.has(candidate)) return candidate
  }
  return `${stem}-${Date.now()}.weave.json`
}

export function formatLibraryTime(ts: number): string {
  if (!ts) return '—'
  const d = new Date(ts)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`
}

export function formatLibrarySize(bytes: number): string {
  if (!bytes) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/* ---------- HTML 快照导出 ---------- */

export interface SnapshotPrivacyHit {
  rule: string
  board: string
  card: string
  frag: string
}
export interface SnapshotBoardRow {
  id: string
  name: string
  cards: number
  kept: boolean
  isRoot: boolean
}
export interface SnapshotFlag {
  board: string
  title: string
  words: string
}
export interface SnapshotScanResult {
  name: string
  mode: 'players' | 'full'
  boards: SnapshotBoardRow[]
  droppedBoards: { name: string; reason: string }[]
  droppedCards: { board: string; title: string; reason: string }[]
  privacy: { hits: SnapshotPrivacyHit[]; images: number; storyNotes: number }
  signals: SnapshotFlag[]
  spoilerFlags: SnapshotFlag[]
  blocked?: boolean
  blockReason?: string
  auditText: string
}

export async function snapshotScan(file: string, mode: 'players' | 'full'): Promise<SnapshotScanResult> {
  const res = await fetch('/api/snapshot/scan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ file, mode }),
  })
  if (!res.ok) {
    let msg = `HTTP ${res.status}`
    try {
      const b = await res.json()
      if (b?.error) msg = b.error
    } catch {}
    throw new Error(msg)
  }
  return (await res.json()) as SnapshotScanResult
}

export function snapshotHtmlUrl(
  file: string,
  mode: 'players' | 'full',
  boardIds: string[],
): string {
  const q = new URLSearchParams({ file, mode })
  if (mode === 'players') q.set('boards', boardIds.join(','))
  return `/api/snapshot/html?${q.toString()}`
}
