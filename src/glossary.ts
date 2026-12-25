import { uid, type Term } from './types'

function normalizeTerm(raw: any, index: number): Term | null {
  const source = String(raw?.source ?? raw?.en ?? raw?.original ?? '').trim()
  const target = String(raw?.target ?? raw?.zh ?? raw?.translation ?? '').trim()
  if (!source || !target) return null
  const now = Date.now()
  return {
    id: typeof raw?.id === 'string' && raw.id ? raw.id : uid(`term${index}`),
    source,
    target,
    type: String(raw?.type ?? 'other'),
    note: String(raw?.note ?? ''),
    createdAt: Number(raw?.createdAt) || now,
    updatedAt: Number(raw?.updatedAt) || now,
  }
}

export function parseGlossary(text: string): Term[] {
  const parsed = JSON.parse(text)
  const rows = Array.isArray(parsed) ? parsed : parsed?.terms ?? parsed?.glossary
  if (!Array.isArray(rows)) throw new Error('找不到 terms 或 glossary 数组')
  return rows.map(normalizeTerm).filter((term): term is Term => Boolean(term))
}

export function mergeTerms(current: Term[], incoming: Term[]) {
  const terms = [...current]
  const keys = new Set(
    current.map((term) => `${term.source.toLocaleLowerCase()}\0${term.target.toLocaleLowerCase()}`),
  )
  let added = 0
  for (const term of incoming) {
    const key = `${term.source.toLocaleLowerCase()}\0${term.target.toLocaleLowerCase()}`
    if (keys.has(key)) continue
    keys.add(key)
    terms.push(term)
    added += 1
  }
  return { terms, added, skipped: incoming.length - added }
}

export async function loadGlossary(): Promise<Term[]> {
  const res = await fetch('/api/glossary')
  if (!res.ok) throw new Error(`术语库读取失败（HTTP ${res.status}）`)
  const data = await res.json()
  return parseGlossary(JSON.stringify(data))
}

export async function saveGlossary(terms: Term[]): Promise<void> {
  const res = await fetch('/api/glossary', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ terms }),
  })
  if (!res.ok) {
    let message = `HTTP ${res.status}`
    try {
      const body = await res.json()
      if (body?.error) message = body.error
    } catch {}
    throw new Error(message)
  }
}
