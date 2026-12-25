import { uid, type SourcePassage } from './types'

interface MarkedParagraph {
  marker: string
  text: string
}

function markedParagraphs(text: string): MarkedParagraph[] {
  const normalized = text.replace(/\r\n?/g, '\n').trim()
  if (!normalized) return []
  const matches = [...normalized.matchAll(/\[\[([A-Za-z0-9_-]*\d[A-Za-z0-9_-]*)\]\][ \t]*/g)]
  if (!matches.length) {
    return normalized
      .split(/\n\s*\n/)
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part, index) => ({ marker: `P${String(index + 1).padStart(5, '0')}`, text: part }))
  }
  return matches.map((match, index) => {
    const start = (match.index ?? 0) + match[0].length
    const end = index + 1 < matches.length ? matches[index + 1].index : normalized.length
    return {
      marker: match[1],
      text: normalized.slice(start, end).trim(),
    }
  })
}

export function alignBilingualText(original: string, translation = '') {
  const sourceRows = markedParagraphs(original).filter((row) => row.text)
  const translatedRows = markedParagraphs(translation).filter((row) => row.text)
  const targetRows = new Map(translatedRows.map((row) => [row.marker, row.text]))
  const sourceMarkers = new Set(sourceRows.map((row) => row.marker))
  const pairs = sourceRows.map((row) => ({
    marker: row.marker,
    original: row.text,
    translation: targetRows.get(row.marker) ?? '',
  }))
  return {
    pairs,
    sourceCount: sourceRows.length,
    targetCount: targetRows.size,
    untranslated: pairs.filter((pair) => !pair.translation).length,
    unmatched: translatedRows.filter((row) => !sourceMarkers.has(row.marker)).length,
  }
}

export function passagesFromPairs(
  work: string,
  pairs: ReturnType<typeof alignBilingualText>['pairs'],
): SourcePassage[] {
  const now = Date.now()
  return pairs.map((pair, index) => ({
    id: uid('source'),
    work,
    locator: `[[${pair.marker}]]`,
    order: index,
    original: pair.original,
    translation: pair.translation,
    note: '',
    url: '',
    createdAt: now,
    updatedAt: now,
  }))
}

export function emptySource(): SourcePassage {
  const now = Date.now()
  return {
    id: uid('source'),
    work: '',
    locator: '',
    original: '',
    translation: '',
    note: '',
    url: '',
    createdAt: now,
    updatedAt: now,
  }
}

export function emptyTerm() {
  const now = Date.now()
  return {
    id: uid('term'),
    source: '',
    target: '',
    type: 'concept',
    note: '',
    createdAt: now,
    updatedAt: now,
  }
}
