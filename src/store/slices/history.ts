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
import { activeBoard, snapshot } from '../shared'

// 撤销/重做（按画布快照，上限 60）
export type HistorySlice = Pick<State, 'past' | 'future' | 'pushHistory' | 'undo' | 'redo'>

export const createHistorySlice: StoreSlice<HistorySlice> = (set, get) => ({
    past: [],
    future: [],
    pushHistory: () => {
      const entry = snapshot(get())
      if (!entry) return
      set((s) => {
        s.past.push(entry)
        if (s.past.length > 60) s.past.shift()
        s.future = []
      })
    },
    undo: () => {
      const s = get()
      const entry = s.past[s.past.length - 1]
      if (!entry) return
      const current = snapshot(s)
      set((st) => {
        st.past.pop()
        if (current) st.future.unshift(current)
        const b = st.project.boards.find((x) => x.id === entry.boardId)
        if (b) {
          b.cards = entry.cards
          b.links = entry.links
        }
        st.activeBoardId = entry.boardId
        st.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
    redo: () => {
      const s = get()
      const entry = s.future[0]
      if (!entry) return
      const current = snapshot(s)
      set((st) => {
        st.future.shift()
        if (current) st.past.push(current)
        const b = st.project.boards.find((x) => x.id === entry.boardId)
        if (b) {
          b.cards = entry.cards
          b.links = entry.links
        }
        st.activeBoardId = entry.boardId
        st.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
})
