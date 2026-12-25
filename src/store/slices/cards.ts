import type { State, StoreSlice } from '../types'
import {
  LINK_COLORS,
  cardPlainText,
  edgeEndpointLinkId,
  emptyProject,
  emptyStoryBoard,
  entityTypeMeta,
  isEdgeEndpoint,
  findBoard,
  flattenBoards,
  nextOrder,
  projectFromTemplate,
  subtreeIds,
  toneForEntity,
  uid,
  type Anchor,
  type Board,
  type Card,
  type DocumentAnchor,
  type Entity,
  type Link,
  type Mark,
  type Project,
  type ProjectTemplate,
  type SourcePassage,
  type StoryEdgeCard,
  type StoryLayoutMode,
  type StoryLink,
  type StoryNote,
  type Term,
  type Toast,
} from '../../types'
import { activeBoard, findNextCardSpot, pruneDanglingEdgeLinks } from '../shared'

// 卡片、连线、批注（按当前画布记历史）
export type CardsSlice = Pick<State, 'addCard' | 'addCardFromSource' | 'addCardFromDocument' | 'updateCard' | 'updateCards' | 'setCardColor' | 'deleteCards' | 'duplicateCards' | 'addLink' | 'updateLink' | 'deleteLinks' | 'addMark' | 'removeLastMark' | 'clearMarks'>

export const createCardsSlice: StoreSlice<CardsSlice> = (set, get) => ({
    addCard: (card, asset) => {
      get().pushHistory()
      set((s) => {
        const b = activeBoard(s)
        if (!b) return
        b.cards.push(card)
        if (asset) s.project.assets[asset.id] = asset.dataUrl
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
    addCardFromSource: (sourceId) => {
      const state = get()
      if (!state.project.sources.some((source) => source.id === sourceId)) return null
      const board = activeBoard(state)
      if (!board) return null
      const { x, y, w, h } = findNextCardSpot(board)
      const id = uid('card')
      get().addCard({
        id,
        kind: 'text',
        x,
        y,
        w,
        h,
        html: '',
        color: 'paper',
        sourceIds: [sourceId],
        createdAt: Date.now(),
      })
      get().focusCard(id)
      return id
    },
    addCardFromDocument: (anchor) => {
      if (!anchor.documentId) return null
      const state = get()
      const board = activeBoard(state)
      if (!board) return null
      const { x, y, w, h } = findNextCardSpot(board)
      const id = uid('card')
      get().addCard({
        id,
        kind: 'text',
        x,
        y,
        w,
        h,
        html: '',
        color: 'paper',
        documentRefs: [{ ...anchor, quote: anchor.quote?.trim() || '' }],
        createdAt: Date.now(),
      })
      set((s) => {
        if (!s.project.documentIds.includes(anchor.documentId)) s.project.documentIds.push(anchor.documentId)
      })
      get().persistSoon()
      get().focusCard(id)
      return id
    },
    updateCard: (id, patch) => {
      set((s) => {
        for (const b of s.project.boards) {
          const c = b.cards.find((x) => x.id === id)
          if (c) {
            Object.assign(c, patch)
            break
          }
        }
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
    updateCards: (patches) => {
      set((s) => {
        for (const b of s.project.boards) {
          for (const c of b.cards) {
            const p = patches[c.id]
            if (p) Object.assign(c, p)
          }
        }
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
    setCardColor: (ids, color) => {
      get().pushHistory()
      set((s) => {
        for (const b of s.project.boards) {
          for (const c of b.cards) {
            if (ids.includes(c.id)) c.color = color
          }
        }
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
    deleteCards: (ids) => {
      if (!ids.length) return
      get().pushHistory()
      const removed = new Set(ids)
      set((s) => {
        for (const b of s.project.boards) {
          b.cards = b.cards.filter((c) => !removed.has(c.id))
          b.links = b.links.filter((l) => !removed.has(l.from) && !removed.has(l.to))
          pruneDanglingEdgeLinks(b)
        }
        if (s.lightboxAssetId) s.lightboxAssetId = null
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
    duplicateCards: (ids) => {
      if (!ids.length) return []
      get().pushHistory()
      const created: string[] = []
      set((s) => {
        const b = activeBoard(s)
        if (!b) return
        const map = new Map<string, string>()
        const originals = b.cards.filter((c) => ids.includes(c.id))
        for (const c of originals) {
          const nid = uid('card')
          map.set(c.id, nid)
          created.push(nid)
          b.cards.push({
            ...c,
            id: nid,
            x: c.x + 28,
            y: c.y + 28,
            createdAt: Date.now(),
          })
        }
        const extra: Link[] = []
        for (const l of b.links) {
          if (map.has(l.from) && map.has(l.to)) {
            extra.push({
              ...l,
              id: uid('link'),
              from: map.get(l.from)!,
              to: map.get(l.to)!,
            })
          }
        }
        b.links.push(...extra)
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
      return created
    },
    addLink: (link) => {
      get().pushHistory()
      set((s) => {
        const b = activeBoard(s)
        if (!b) return
        if (link.from === link.to) return
        b.links.push(link)
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
    updateLink: (id, patch) => {
      get().pushHistory()
      set((s) => {
        for (const b of s.project.boards) {
          const l = b.links.find((x) => x.id === id)
          if (l) {
            Object.assign(l, patch)
            break
          }
        }
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
    deleteLinks: (ids) => {
      if (!ids.length) return
      get().pushHistory()
      set((s) => {
        for (const b of s.project.boards) {
          b.links = b.links.filter((l) => !ids.includes(l.id))
          pruneDanglingEdgeLinks(b)
        }
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
    addMark: (cardId, mark) => {
      get().pushHistory()
      set((s) => {
        for (const b of s.project.boards) {
          const c = b.cards.find((x) => x.id === cardId)
          if (c) {
            c.marks = [...(c.marks ?? []), mark]
            break
          }
        }
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
    removeLastMark: (cardId) => {
      const has = get().project.boards.some(
        (b) => (b.cards.find((c) => c.id === cardId)?.marks?.length ?? 0) > 0,
      )
      if (!has) return
      get().pushHistory()
      set((s) => {
        for (const b of s.project.boards) {
          const c = b.cards.find((x) => x.id === cardId)
          if (c) {
            c.marks = (c.marks ?? []).slice(0, -1)
            break
          }
        }
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
    clearMarks: (cardId) => {
      get().pushHistory()
      set((s) => {
        for (const b of s.project.boards) {
          const c = b.cards.find((x) => x.id === cardId)
          if (c) {
            c.marks = []
            break
          }
        }
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
})
