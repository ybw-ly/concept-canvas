import { cardPlainText, type Project } from '../types'
import type { LibrarySearchMatch, LibrarySearchMatchType } from '../library'

interface Record_ {
  type: LibrarySearchMatchType
  id?: string
  boardId?: string
  boardName?: string
  kind?: string
  title: string
  text: string
}

function snippet(text: string, terms: string[], radius = 36): string {
  const lower = text.toLowerCase()
  let first = -1
  for (const t of terms) {
    const i = lower.indexOf(t)
    if (i >= 0 && (first < 0 || i < first)) first = i
  }
  if (first < 0) return text.slice(0, 90)
  const start = Math.max(0, first - radius)
  const end = Math.min(text.length, first + radius)
  return `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`
}

function score(rec: Record_, terms: string[], q: string): number {
  const title = rec.title.toLowerCase()
  const text = rec.text.toLowerCase()
  let total = 0
  for (const t of terms) {
    if (!text.includes(t)) return 0
    if (title.includes(t)) total += 6
    let idx = 0
    let n = 0
    while (idx !== -1 && n < 8) {
      idx = text.indexOf(t, idx)
      if (idx !== -1) {
        n += 1
        idx += t.length
      }
    }
    total += Math.min(n, 5)
  }
  if (title === q) total += 10
  if (rec.type === 'card') total += 2
  return total
}

/**
 * 在内存里的当前项目上做关键词搜索。
 * 和 launcher/server.cjs 的 searchVault 保持同一套口径：
 * 空格分词后要求全部命中，标题命中权重更高。
 * 当前项目可能还没写进笔记库，所以不能只靠服务端。
 */
export function searchProject(
  project: Project,
  query: string,
  limit = 12,
): LibrarySearchMatch[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const terms = q.split(/\s+/).filter(Boolean).slice(0, 8)
  const records: Record_[] = []

  if (project.name) {
    records.push({ type: 'note', id: project.id, title: project.name, text: project.name })
  }

  const entities = new Map(project.entities.map((e) => [e.id, e]))
  for (const e of project.entities) {
    records.push({
      type: 'entity',
      id: e.id,
      title: e.name,
      text: [e.name, ...(e.aliases ?? [])].join(' '),
    })
  }

  for (const b of project.boards) {
    const period = [b.period?.label, b.period?.start, b.period?.end]
      .filter(Boolean)
      .join(' ')
    records.push({
      type: 'board',
      id: b.id,
      boardId: b.id,
      boardName: b.name,
      title: b.name || '未命名画布',
      text: [b.name, period, b.summary ?? ''].join(' '),
    })
    for (const c of b.cards) {
      const ent = c.entityId ? entities.get(c.entityId) : undefined
      const plain = c.kind === 'image' ? '' : cardPlainText(c)
      records.push({
        type: 'card',
        id: c.id,
        boardId: b.id,
        boardName: b.name,
        kind: c.kind,
        title:
          ent?.name ||
          plain.slice(0, 30) ||
          (c.kind === 'image' ? '图片卡' : '空白卡片'),
        text: [plain, ent?.name ?? ''].filter(Boolean).join(' '),
      })
    }
    for (const l of b.links) {
      if (!l.label) continue
      records.push({
        type: 'link',
        id: l.id,
        boardId: b.id,
        boardName: b.name,
        title: l.label,
        text: l.label,
      })
    }
  }

  for (const n of project.story.notes) {
    if (n.kind !== 'text' || !n.text) continue
    records.push({
      type: 'story',
      id: n.id,
      title: n.text.slice(0, 30),
      text: n.text,
    })
  }
  for (const [edgeId, card] of Object.entries(project.story.edgeCards)) {
    if (!card?.text) continue
    records.push({
      type: 'story',
      id: edgeId,
      title: card.text.slice(0, 30),
      text: card.text,
    })
  }
  for (const l of project.story.links) {
    if (!l.label) continue
    records.push({ type: 'story', id: l.id, title: l.label, text: l.label })
  }

  return records
    .map((rec) => ({ rec, s: score(rec, terms, q) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map(({ rec }) => ({
      type: rec.type,
      id: rec.id,
      boardId: rec.boardId,
      boardName: rec.boardName,
      kind: rec.kind,
      title: rec.title,
      snippet: snippet(rec.text, terms),
    }))
}
