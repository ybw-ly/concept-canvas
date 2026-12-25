'use strict'
// 笔记库全局搜索（从 server.cjs 拆出，便于单测）
const fs = require('fs')
const path = require('path')

function stripHtml(s) {
  if (!s) return ''
  return String(s)
    .replace(/<\/(?:div|p|li)>/gi, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;?/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&[a-z]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function buildSearchDoc(p) {
  const records = []
  if (p.name) records.push({ type: 'note', id: p.id || '', title: p.name, text: p.name })
  const entities = new Map()
  for (const e of p.entities || []) {
    if (!e || !e.id) continue
    entities.set(e.id, e)
    records.push({
      type: 'entity',
      id: e.id,
      title: e.name || '',
      text: [e.name || '', ...(e.aliases || [])].join(' '),
    })
  }
  for (const b of p.boards || []) {
    if (!b || !b.id) continue
    const boardName = b.name || ''
    const period = [b.period?.label, b.period?.start, b.period?.end]
      .filter(Boolean)
      .join(' ')
    records.push({
      type: 'board',
      boardId: b.id,
      boardName,
      id: b.id,
      title: boardName || '未命名画布',
      text: [boardName, period, b.summary || ''].join(' '),
    })
    for (const c of b.cards || []) {
      const ent = c.entityId ? entities.get(c.entityId) : null
      const plain = c.kind === 'image' ? '' : stripHtml(c.html)
      records.push({
        type: 'card',
        boardId: b.id,
        boardName,
        id: c.id,
        kind: c.kind,
        title:
          ent?.name ||
          plain.slice(0, 30) ||
          (c.kind === 'image' ? '图片卡' : '空白卡片'),
        text: [plain, ent?.name || ''].filter(Boolean).join(' '),
      })
    }
    for (const l of b.links || []) {
      if (!l?.label) continue
      records.push({
        type: 'link',
        boardId: b.id,
        boardName,
        id: l.id,
        title: l.label,
        text: l.label,
      })
    }
  }
  const story = p.story
  if (story) {
    for (const n of story.notes || []) {
      if (n?.kind !== 'text' || !n.text) continue
      records.push({
        type: 'story',
        id: n.id,
        title: n.text.slice(0, 30),
        text: n.text,
      })
    }
    for (const [edgeId, card] of Object.entries(story.edgeCards || {})) {
      if (!card?.text) continue
      records.push({
        type: 'story',
        id: edgeId,
        title: card.text.slice(0, 30),
        text: card.text,
      })
    }
    for (const l of story.links || []) {
      if (!l?.label) continue
      records.push({ type: 'story', id: l.id, title: l.label, text: l.label })
    }
  }
  return {
    name: p.name || '',
    updatedAt: Number(p.updatedAt) || 0,
    records,
  }
}

function scoreRecord(rec, terms, q) {
  const title = rec.title.toLowerCase()
  const text = rec.text.toLowerCase()
  let score = 0
  for (const t of terms) {
    if (!text.includes(t)) return 0
    if (title.includes(t)) score += 6
    let idx = 0
    let n = 0
    while (idx !== -1 && n < 8) {
      idx = text.indexOf(t, idx)
      if (idx !== -1) {
        n += 1
        idx += t.length
      }
    }
    score += Math.min(n, 5)
  }
  if (title === q) score += 10
  if (rec.type === 'card') score += 2
  return score
}

function makeSnippet(text, terms, radius = 36) {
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

function createSearch(vaultRoot) {
  const VAULT_ROOT = path.resolve(vaultRoot)
  /** 按文件 mtime+size 缓存的搜索文档，改过的笔记才会重新解析 */
  const searchCache = new Map()

  function collectVaultFiles() {
    const out = []
    const walk = (dir, depth) => {
      if (depth > 4) return
      let entries = []
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true })
      } catch {
        return
      }
      for (const ent of entries) {
        if (ent.name.startsWith('.')) continue
        const full = path.join(dir, ent.name)
        if (ent.isDirectory()) walk(full, depth + 1)
        else if (/\.weave\.json$/i.test(ent.name)) out.push(full)
      }
    }
    walk(VAULT_ROOT, 0)
    return out
  }

  /** 遍历笔记库，返回命中的笔记（每篇最多 12 条命中，最多 25 篇） */
  function searchVault(rawQuery) {
    const q = String(rawQuery || '').trim().toLowerCase()
    if (!q) return { query: '', total: 0, items: [] }
    const terms = q.split(/\s+/).filter(Boolean).slice(0, 8)
    const items = []
    let total = 0

    for (const full of collectVaultFiles()) {
      let st
      try {
        st = fs.statSync(full)
      } catch {
        continue
      }
      const key = `${st.mtimeMs}:${st.size}`
      let cached = searchCache.get(full)
      if (!cached || cached.key !== key) {
        try {
          const p = JSON.parse(fs.readFileSync(full, 'utf8'))
          cached = { key, doc: buildSearchDoc(p) }
          searchCache.set(full, cached)
        } catch {
          continue
        }
      }
      const doc = cached.doc
      const matches = []
      for (const rec of doc.records) {
        const score = scoreRecord(rec, terms, q)
        if (score > 0) {
          matches.push({
            type: rec.type,
            id: rec.id,
            boardId: rec.boardId,
            boardName: rec.boardName,
            kind: rec.kind,
            title: rec.title,
            snippet: makeSnippet(rec.text, terms),
            score,
          })
        }
      }
      if (!matches.length) continue
      matches.sort((a, b) => b.score - a.score)
      total += matches.length
      items.push({
        file: path.relative(VAULT_ROOT, full).split(path.sep).join('/'),
        name: doc.name || path.basename(full).replace(/\.weave\.json$/i, ''),
        updatedAt: doc.updatedAt || st.mtimeMs,
        count: matches.length,
        best: matches[0].score,
        matches: matches.slice(0, 12).map(({ score, ...m }) => m),
      })
    }

    items.sort((a, b) => b.best - a.best || b.updatedAt - a.updatedAt)
    return { query: q, total, items: items.slice(0, 25) }
  }

  return { searchVault }
}

module.exports = { stripHtml, buildSearchDoc, scoreRecord, makeSnippet, createSearch }
