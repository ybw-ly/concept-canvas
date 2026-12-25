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

// 界面状态：弹窗、焦点、高亮、成线拖拽、Toast
let toastTimer: ReturnType<typeof setTimeout> | null = null
export type UiSlice = Pick<State, 'view' | 'toast' | 'focusCardId' | 'focusSeq' | 'activeSourceId' | 'sourceFocusSeq' | 'activeDocumentId' | 'activeDocumentPage' | 'activeDocumentQuote' | 'documentFocusSeq' | 'editingLinkId' | 'lightboxAssetId' | 'linking' | 'periodDialogBoardId' | 'diffPair' | 'entityPanelId' | 'entityDialog' | 'referenceDialog' | 'editingStoryEdgeId' | 'setView' | 'openPeriodDialog' | 'openDiff' | 'openEntityPanel' | 'openEntityDialog' | 'openReferences' | 'closeReferences' | 'showSource' | 'showDocument' | 'openCardSource' | 'startLink' | 'cancelLink' | 'focusCard' | 'clearFocus' | 'openLinkEditor' | 'openLightbox' | 'showToast' | 'openStoryEdgeEditor'>

export const createUiSlice: StoreSlice<UiSlice> = (set, get) => ({
    view: 'canvas',
    toast: null,
    focusCardId: null,
    focusSeq: 0,
    activeSourceId: null,
    sourceFocusSeq: 0,
    activeDocumentId: null,
    activeDocumentPage: 1,
    activeDocumentQuote: '',
    documentFocusSeq: 0,
    editingLinkId: null,
    lightboxAssetId: null,
    linking: null,
    periodDialogBoardId: null,
    diffPair: null,
    entityPanelId: null,
    entityDialog: null,
    referenceDialog: null,
    editingStoryEdgeId: null,
    setView: (v) => set((s) => { s.view = v }),
    openPeriodDialog: (id) => set((s) => { s.periodDialogBoardId = id }),
    openDiff: (from, to) =>
      set((s) => {
        s.diffPair = from && to ? { from, to } : null
      }),
    openEntityPanel: (id) => set((s) => { s.entityPanelId = id }),
    openEntityDialog: (d) => set((s) => { s.entityDialog = d }),
    openReferences: (tab, cardId) =>
      set((s) => {
        s.referenceDialog = { tab, ...(cardId ? { cardId } : {}) }
      }),
    closeReferences: () =>
      set((s) => {
        s.referenceDialog = null
      }),
    showSource: (id) =>
      set((s) => {
        s.activeSourceId = id
        s.sourceFocusSeq += 1
      }),
    showDocument: (anchor) =>
      set((s) => {
        s.activeDocumentId = anchor.documentId
        s.activeDocumentPage = Math.max(1, Math.round(anchor.page))
        s.activeDocumentQuote = anchor.quote ?? ''
        s.documentFocusSeq += 1
      }),
    openCardSource: (cardId) => {
      const state = get()
      for (const board of state.project.boards) {
        const card = board.cards.find((item) => item.id === cardId)
        if (!card) continue
        set((s) => {
          s.activeBoardId = board.id
          s.view = 'study'
          const anchor = card.documentRefs?.[0]
          if (anchor) {
            s.activeDocumentId = anchor.documentId
            s.activeDocumentPage = Math.max(1, Math.round(anchor.page))
            s.activeDocumentQuote = anchor.quote ?? ''
            s.documentFocusSeq += 1
          } else if (card.sourceIds?.[0]) {
            s.activeSourceId = card.sourceIds[0]
            s.sourceFocusSeq += 1
          }
        })
        return
      }
    },
    startLink: (fromId, fromAnchor, startX, startY) =>
      set((s) => {
        s.linking = { fromId, fromAnchor, startX, startY }
      }),
    cancelLink: () =>
      set((s) => {
        s.linking = null
      }),
    focusCard: (id) =>
      set((s) => {
        s.focusCardId = id
        s.focusSeq += 1
      }),
    clearFocus: () =>
      set((s) => {
        s.focusCardId = null
      }),
    openLinkEditor: (id) =>
      set((s) => {
        s.editingLinkId = id
      }),
    openLightbox: (assetId) =>
      set((s) => {
        s.lightboxAssetId = assetId
      }),
    showToast: (text, kind = 'info') => {
      set({ toast: { id: Date.now(), text, kind } })
      if (toastTimer) clearTimeout(toastTimer)
      toastTimer = setTimeout(() => set({ toast: null }), 2600)
    },
    openStoryEdgeEditor: (id) => set((s) => { s.editingStoryEdgeId = id }),
})
