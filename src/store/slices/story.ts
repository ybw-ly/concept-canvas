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
import { storyOf } from '../shared'

// 故事板：便签、自由连线、边上卡片
export type StorySlice = Pick<State, 'setStoryPositions' | 'clearStoryPositions' | 'setStoryLayoutMode' | 'addStoryNote' | 'updateStoryNote' | 'deleteStoryNotes' | 'addStoryLink' | 'updateStoryLink' | 'deleteStoryLinks' | 'updateStoryEdgeCard' | 'deleteStoryEdgeCard'>

export const createStorySlice: StoreSlice<StorySlice> = (set, get) => ({
    setStoryPositions: (positions) => {
      set((s) => {
        Object.assign(storyOf(s.project).positions, positions)
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
    clearStoryPositions: () => {
      set((s) => {
        storyOf(s.project).positions = {}
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
    setStoryLayoutMode: (mode) => {
      set((s) => {
        storyOf(s.project).layoutMode = mode
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
    addStoryNote: (note, asset) => {
      set((s) => {
        storyOf(s.project).notes.push(note)
        if (asset) s.project.assets[asset.id] = asset.dataUrl
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
    updateStoryNote: (id, patch) => {
      set((s) => {
        const n = storyOf(s.project).notes.find((x) => x.id === id)
        if (n) Object.assign(n, patch)
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
    deleteStoryNotes: (ids) => {
      if (!ids.length) return
      const idSet = new Set(ids)
      const keys = new Set(ids.map((id) => `n:${id}`))
      set((s) => {
        const st = storyOf(s.project)
        st.notes = st.notes.filter((n) => !idSet.has(n.id))
        const removedLinks = st.links.filter(
          (l) => keys.has(l.from) || keys.has(l.to),
        )
        for (const l of removedLinks) delete st.edgeCards[`s:${l.id}`]
        st.links = st.links.filter((l) => !keys.has(l.from) && !keys.has(l.to))
        for (const key of Object.keys(st.positions)) {
          if (keys.has(key)) delete st.positions[key]
        }
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
    addStoryLink: (from, to) => {
      if (!from || !to || from === to) return null
      const state = get()
      const dup = storyOf(state.project).links.some(
        (l) => (l.from === from && l.to === to) || (l.from === to && l.to === from),
      )
      if (dup) return null
      const id = uid('slink')
      set((s) => {
        storyOf(s.project).links.push({
          id,
          from,
          to,
          label: '',
          color: LINK_COLORS[0],
        })
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
      return id
    },
    updateStoryLink: (id, patch) => {
      set((s) => {
        const l = storyOf(s.project).links.find((x) => x.id === id)
        if (l) Object.assign(l, patch)
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
    deleteStoryLinks: (ids) => {
      if (!ids.length) return
      set((s) => {
        const st = storyOf(s.project)
        for (const id of ids) delete st.edgeCards[`s:${id}`]
        st.links = st.links.filter((l) => !ids.includes(l.id))
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
    updateStoryEdgeCard: (edgeId, patch) => {
      set((s) => {
        const st = storyOf(s.project)
        const cur = st.edgeCards[edgeId] ?? { text: '' }
        st.edgeCards[edgeId] = { ...cur, ...patch }
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
    deleteStoryEdgeCard: (edgeId) => {
      set((s) => {
        delete storyOf(s.project).edgeCards[edgeId]
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
})
