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
import { cloneCardsAndLinks, firstPeriodId, storyOf } from '../shared'

// 项目/画布树/实体/文献引用
export type ProjectSlice = Pick<State, 'project' | 'activeBoardId' | 'ready' | 'dirty' | 'libraryFile' | 'hydrate' | 'newProject' | 'renameProject' | 'setLibraryFile' | 'setActiveBoard' | 'renameBoard' | 'updateBoardMeta' | 'addPeriod' | 'addProcess' | 'addBranch' | 'cloneBoardAsNext' | 'importBoard' | 'deleteBoard' | 'createEntity' | 'updateEntity' | 'deleteEntity' | 'assignEntityToCard' | 'addEntityCard' | 'attachDocument' | 'addSources' | 'updateSource' | 'deleteSource' | 'toggleCardSource' | 'linkTermToEntity'>

export const createProjectSlice: StoreSlice<ProjectSlice> = (set, get) => ({
    project: emptyProject(),
    activeBoardId: '',
    ready: false,
    dirty: false,
    libraryFile: null,
    hydrate: (p) =>
      set((s) => {
        if (!p.story) p.story = emptyStoryBoard()
        if (!p.story.positions) p.story.positions = {}
        if (!Array.isArray(p.story.notes)) p.story.notes = []
        if (!Array.isArray(p.story.links)) p.story.links = []
        if (!p.story.edgeCards) p.story.edgeCards = {}
        if (p.story.layoutMode !== 'tree' && p.story.layoutMode !== 'network') {
          p.story.layoutMode = 'network'
        }
        s.project = p
        s.activeBoardId = firstPeriodId(p)
        s.view = p.sources?.length || p.documentIds?.length ? 'study' : 'canvas'
        s.activeSourceId = null
        s.activeDocumentId = null
        s.activeDocumentQuote = ''
        s.ready = true
        s.past = []
        s.future = []
        s.periodDialogBoardId = null
        s.diffPair = null
        s.entityPanelId = null
        s.entityDialog = null
        s.referenceDialog = null
        s.editingStoryEdgeId = null
      }),
    newProject: (template = 'blank') => {
      const p = projectFromTemplate('我的概念板', template)
      set((s) => {
        s.project = p
        s.activeBoardId = firstPeriodId(p)
        s.view = p.sources?.length || p.documentIds?.length ? 'study' : 'canvas'
        s.activeSourceId = null
        s.activeDocumentId = null
        s.activeDocumentQuote = ''
        s.ready = true
        s.libraryFile = null
        s.past = []
        s.future = []
        s.referenceDialog = null
        s.editingStoryEdgeId = null
      })
      get().persistSoon()
    },
    renameProject: (name) => {
      set((s) => {
        s.project.name = name
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
    setLibraryFile: (file) =>
      set((s) => {
        s.libraryFile = file
      }),
    setActiveBoard: (id) =>
      set((s) => {
        s.activeBoardId = id
        s.linking = null
      }),
    renameBoard: (id, name) => {
      set((s) => {
        const b = findBoard(s.project, id)
        if (b) b.name = name.trim() || b.name
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
    updateBoardMeta: (id, patch) => {
      set((s) => {
        const b = findBoard(s.project, id)
        if (b) {
          if (patch.name !== undefined) b.name = patch.name
          if (patch.period !== undefined) b.period = patch.period
          if (patch.summary !== undefined) b.summary = patch.summary
        }
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
    addPeriod: (parentId, branchId) => {
      const state = get()
      const parent = findBoard(state.project, parentId)
      if (!parent) return null
      let pid = parent.id
      let bid = branchId ?? parent.branches?.[0]?.id ?? null
      if (parent.kind === 'period') {
        pid = parent.parentId ?? state.project.rootId
        bid = parent.branchId
      }
      const order = nextOrder(state.project, pid, bid)
      const id = uid('board')
      set((s) => {
        s.project.boards.push({
          id,
          name: '新的一段',
          kind: 'period',
          parentId: pid,
          branchId: bid,
          order,
          cards: [],
          links: [],
          period: {},
          summary: '',
        })
        s.activeBoardId = id
        s.view = 'canvas'
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
      return id
    },
    addProcess: (parentId, branchId) => {
      const state = get()
      const parent = findBoard(state.project, parentId)
      if (!parent) return null
      let pid = parent.id
      let bid = branchId ?? parent.branches?.[0]?.id ?? null
      if (parent.kind === 'period') {
        pid = parent.parentId ?? state.project.rootId
        bid = parent.branchId
      }
      const order = nextOrder(state.project, pid, bid)
      const processId = uid('board')
      const branch = uid('branch')
      const firstPeriodId = uid('board')
      set((s) => {
        s.project.boards.push({
          id: processId,
          name: '新过程',
          kind: 'process',
          parentId: pid,
          branchId: bid,
          order,
          cards: [],
          links: [],
          period: {},
          summary: '',
          branches: [{ id: branch, name: '主线', order: 0 }],
        })
        s.project.boards.push({
          id: firstPeriodId,
          name: '第一步',
          kind: 'period',
          parentId: processId,
          branchId: branch,
          order: 0,
          cards: [],
          links: [],
          period: {},
          summary: '',
        })
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
      return { processId, firstPeriodId }
    },
    addBranch: (processId, cloneFromBoardId) => {
      const state = get()
      const proc = findBoard(state.project, processId)
      if (!proc || proc.kind !== 'process') return null
      const branchOrder = proc.branches?.length ?? 0
      const branch = {
        id: uid('branch'),
        name: `分支 ${branchOrder + 1}`,
        order: branchOrder,
      }
      let cards: Card[] = []
      let links: Link[] = []
      if (cloneFromBoardId) {
        const src = findBoard(state.project, cloneFromBoardId)
        if (src) {
          const cloned = cloneCardsAndLinks(src)
          cards = cloned.cards
          links = cloned.links
        }
      }
      const periodId = uid('board')
      set((s) => {
        const p = findBoard(s.project, processId)
        if (!p) return
        p.branches = [...(p.branches ?? []), branch]
        s.project.boards.push({
          id: periodId,
          name: '分支起点',
          kind: 'period',
          parentId: processId,
          branchId: branch.id,
          order: 0,
          cards,
          links,
          period: {},
          summary: '',
        })
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
      return branch.id
    },
    cloneBoardAsNext: (boardId) => {
      const state = get()
      const src = findBoard(state.project, boardId)
      if (!src || src.kind !== 'period' || !src.parentId) {
        get().showToast('只有时间段可以克隆为下一段', 'error')
        return null
      }
      const { cards, links } = cloneCardsAndLinks(src)
      const newId = uid('board')
      set((s) => {
        for (const b of s.project.boards) {
          if (
            b.parentId === src.parentId &&
            b.branchId === src.branchId &&
            b.order > src.order
          ) {
            b.order += 1
          }
        }
        s.project.boards.push({
          id: newId,
          name: `${src.name}（后续）`,
          kind: 'period',
          parentId: src.parentId,
          branchId: src.branchId,
          order: src.order + 1,
          cards,
          links,
          period: {},
          summary: '',
        })
        s.activeBoardId = newId
        s.view = 'canvas'
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
      return newId
    },
    importBoard: (board) => {
      const state = get()
      const root = findBoard(state.project, state.project.rootId)
      const parentId = root?.id ?? state.project.rootId
      const branchId = root?.branches?.[0]?.id ?? null
      const order = nextOrder(state.project, parentId, branchId)
      const id = uid('board')
      set((s) => {
        s.project.boards.push({
          ...board,
          id,
          kind: 'period',
          parentId,
          branchId,
          order,
        })
        s.activeBoardId = id
        s.view = 'canvas'
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
      return id
    },

    deleteBoard: (id) => {
      const state = get()
      if (id === state.project.rootId) {
        get().showToast('根进程不能删除', 'error')
        return
      }
      const ids = new Set(subtreeIds(state.project, id))
      const branchKeys = state.project.boards
        .filter((b) => ids.has(b.id))
        .flatMap((b) => (b.branches ?? []).map((br) => `br:${br.id}`))
      set((s) => {
        s.project.boards = s.project.boards.filter((b) => !ids.has(b.id))
        if (ids.has(s.activeBoardId)) s.activeBoardId = s.project.rootId
        if (s.periodDialogBoardId && ids.has(s.periodDialogBoardId)) {
          s.periodDialogBoardId = null
        }
        if (
          s.diffPair &&
          (ids.has(s.diffPair.from) || ids.has(s.diffPair.to))
        ) {
          s.diffPair = null
        }

        // 清掉故事板上指向已删除画布的自由连线和手动位置
        const st = storyOf(s.project)
        const boardKeys = new Set([...ids].map((x) => `b:${x}`))
        const removedLinks = st.links.filter(
          (l) => boardKeys.has(l.from) || boardKeys.has(l.to),
        )
        for (const l of removedLinks) delete st.edgeCards[`s:${l.id}`]
        st.links = st.links.filter(
          (l) => !boardKeys.has(l.from) && !boardKeys.has(l.to),
        )
        for (const key of boardKeys) delete st.positions[key]
        for (const key of branchKeys) {
          delete st.positions[key]
          delete st.positions[`add:${key.slice(3)}`]
        }

        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
    createEntity: (name, type, color) => {
      const state = get()
      const n = name.trim() || '未命名实体'
      const existing = state.project.entities.find((e) => e.name === n)
      if (existing) return existing.id
      const id = uid('ent')
      const c = color ?? entityTypeMeta(type).color
      set((s) => {
        s.project.entities.push({ id, name: n, type, color: c })
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
      return id
    },
    updateEntity: (id, patch) => {
      set((s) => {
        const e = s.project.entities.find((x) => x.id === id)
        if (e) Object.assign(e, patch)
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
    deleteEntity: (id) => {
      set((s) => {
        s.project.entities = s.project.entities.filter((e) => e.id !== id)
        for (const b of s.project.boards) {
          for (const c of b.cards) {
            if (c.entityId === id) delete c.entityId
          }
        }
        if (s.entityPanelId === id) s.entityPanelId = null
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
    assignEntityToCard: (cardId, entityId) => {
      set((s) => {
        for (const b of s.project.boards) {
          const c = b.cards.find((x) => x.id === cardId)
          if (c) {
            c.entityId = entityId
            const ent = s.project.entities.find((e) => e.id === entityId)
            if (ent && cardPlainText(c).trim() === ent.name) c.html = ''
            break
          }
        }
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
    addEntityCard: (entityId, flowX, flowY) => {
      const state = get()
      const entity = state.project.entities.find((e) => e.id === entityId)
      if (!entity) return null
      const id = uid('card')
      get().addCard({
        id,
        kind: 'text',
        entityId,
        x: Math.round(flowX - 140),
        y: Math.round(flowY - 80),
        w: 280,
        h: 160,
        html: '',
        color: toneForEntity(entity.type),
        createdAt: Date.now(),
      })
      get().focusCard(id)
      return id
    },
    attachDocument: (id) => {
      set((s) => {
        if (!s.project.documentIds.includes(id)) s.project.documentIds.push(id)
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
      get().showDocument({ documentId: id, page: 1 })
    },
    addSources: (sources) => {
      if (!sources.length) return
      set((s) => {
        s.project.sources.push(...sources)
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
    updateSource: (id, patch) => {
      set((s) => {
        const source = s.project.sources.find((x) => x.id === id)
        if (source) Object.assign(source, patch, { updatedAt: Date.now() })
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
    deleteSource: (id) => {
      set((s) => {
        s.project.sources = s.project.sources.filter((x) => x.id !== id)
        if (s.activeSourceId === id) s.activeSourceId = null
        for (const board of s.project.boards) {
          for (const card of board.cards) {
            if (card.sourceIds?.includes(id)) {
              card.sourceIds = card.sourceIds.filter((x) => x !== id)
              if (!card.sourceIds.length) delete card.sourceIds
            }
          }
        }
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
    toggleCardSource: (cardId, sourceId) => {
      get().pushHistory()
      set((s) => {
        for (const board of s.project.boards) {
          const card = board.cards.find((x) => x.id === cardId)
          if (!card) continue
          const ids = new Set(card.sourceIds ?? [])
          if (ids.has(sourceId)) ids.delete(sourceId)
          else ids.add(sourceId)
          card.sourceIds = [...ids]
          if (!card.sourceIds.length) delete card.sourceIds
          break
        }
        s.project.updatedAt = Date.now()
      })
      get().persistSoon()
    },
    linkTermToEntity: (term) => {
      const state = get()
      const existing = state.project.entities.find(
        (e) => e.termId === term.id || e.name === term.target,
      )
      const aliases = (current?: string[]) =>
        [...new Set([...(current ?? []), term.source].filter(Boolean))]
      if (existing) {
        get().updateEntity(existing.id, {
          termId: term.id,
          aliases: aliases(existing.aliases),
        })
        return existing.id
      }
      const id = get().createEntity(term.target, term.type)
      get().updateEntity(id, { termId: term.id, aliases: aliases() })
      return id
    },
})
