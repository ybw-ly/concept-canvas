import type { StateCreator } from 'zustand'
import type {
  Anchor,
  Board,
  Card,
  DocumentAnchor,
  Entity,
  Link,
  Mark,
  Project,
  ProjectTemplate,
  SourcePassage,
  StoryEdgeCard,
  StoryLayoutMode,
  StoryLink,
  StoryNote,
  Term,
  Toast,
} from '../types'

export interface HistoryEntry {
  boardId: string
  cards: Card[]
  links: Link[]
}

export type ViewMode = 'study' | 'canvas' | 'story'
export type ReferenceTab = 'sources' | 'terms'

export type EntityDialogState =
  | { mode: 'new' }
  | { mode: 'card'; cardId: string }

export interface State {
  project: Project
  activeBoardId: string
  view: ViewMode
  ready: boolean
  dirty: boolean
  /** 当前项目对应的笔记库文件（相对库根目录）；null 表示只在浏览器里 */
  libraryFile: string | null
  toast: Toast | null
  past: HistoryEntry[]
  future: HistoryEntry[]

  focusCardId: string | null
  focusSeq: number
  /** 原文工作区当前锚点 */
  activeSourceId: string | null
  sourceFocusSeq: number
  activeDocumentId: string | null
  activeDocumentPage: number
  activeDocumentQuote: string
  documentFocusSeq: number
  editingLinkId: string | null
  lightboxAssetId: string | null
  linking: {
    fromId: string
    /** 从关系标签拉线时没有卡片锚点 */
    fromAnchor?: Anchor
    startX: number
    startY: number
  } | null

  periodDialogBoardId: string | null
  diffPair: { from: string; to: string } | null
  entityPanelId: string | null
  entityDialog: EntityDialogState | null
  referenceDialog: { tab: ReferenceTab; cardId?: string } | null
  editingStoryEdgeId: string | null

  hydrate: (p: Project) => void
  newProject: (template?: ProjectTemplate) => void
  renameProject: (name: string) => void
  setLibraryFile: (file: string | null) => void
  setView: (v: ViewMode) => void
  setActiveBoard: (id: string) => void
  renameBoard: (id: string, name: string) => void
  updateBoardMeta: (
    id: string,
    patch: Partial<Pick<Board, 'name' | 'period' | 'summary'>>,
  ) => void
  addPeriod: (parentId: string, branchId?: string | null) => string | null
  addProcess: (
    parentId: string,
    branchId?: string | null,
  ) => { processId: string; firstPeriodId: string } | null
  addBranch: (processId: string, cloneFromBoardId?: string) => string | null
  cloneBoardAsNext: (boardId: string) => string | null
  /** 导入外部画布（JSON Canvas 等）：挂到根分支末尾并切过去 */
  importBoard: (board: Board) => string
  deleteBoard: (id: string) => void

  createEntity: (name: string, type: string, color?: string) => string
  updateEntity: (id: string, patch: Partial<Entity>) => void
  deleteEntity: (id: string) => void
  assignEntityToCard: (cardId: string, entityId: string) => void
  addEntityCard: (entityId: string, flowX: number, flowY: number) => string | null

  openPeriodDialog: (id: string | null) => void
  openDiff: (from: string | null, to: string | null) => void
  openEntityPanel: (id: string | null) => void
  openEntityDialog: (d: EntityDialogState | null) => void
  openReferences: (tab: ReferenceTab, cardId?: string) => void
  closeReferences: () => void
  showSource: (id: string) => void
  showDocument: (anchor: DocumentAnchor) => void
  openCardSource: (cardId: string) => void
  attachDocument: (id: string) => void

  addSources: (sources: SourcePassage[]) => void
  updateSource: (id: string, patch: Partial<SourcePassage>) => void
  deleteSource: (id: string) => void
  toggleCardSource: (cardId: string, sourceId: string) => void
  linkTermToEntity: (term: Term) => string

  /** 故事板：手动位置 / 自由卡片 / 自由连线 */
  setStoryPositions: (positions: Record<string, { x: number; y: number }>) => void
  clearStoryPositions: () => void
  setStoryLayoutMode: (mode: StoryLayoutMode) => void
  addStoryNote: (note: StoryNote, asset?: { id: string; dataUrl: string }) => void
  updateStoryNote: (id: string, patch: Partial<StoryNote>) => void
  deleteStoryNotes: (ids: string[]) => void
  addStoryLink: (from: string, to: string) => string | null
  updateStoryLink: (id: string, patch: Partial<StoryLink>) => void
  deleteStoryLinks: (ids: string[]) => void
  updateStoryEdgeCard: (edgeId: string, patch: Partial<StoryEdgeCard>) => void
  deleteStoryEdgeCard: (edgeId: string) => void
  openStoryEdgeEditor: (edgeId: string | null) => void

  addCard: (card: Card, asset?: { id: string; dataUrl: string }) => void
  addCardFromSource: (sourceId: string) => string | null
  addCardFromDocument: (anchor: DocumentAnchor) => string | null
  updateCard: (id: string, patch: Partial<Card>) => void
  updateCards: (patches: Record<string, Partial<Card>>) => void
  setCardColor: (ids: string[], color: string) => void
  deleteCards: (ids: string[]) => void
  duplicateCards: (ids: string[]) => string[]

  addLink: (link: Link) => void
  updateLink: (id: string, patch: Partial<Link>) => void
  deleteLinks: (ids: string[]) => void

  startLink: (fromId: string, fromAnchor: Anchor | undefined, startX: number, startY: number) => void
  cancelLink: () => void
  addMark: (cardId: string, mark: Mark) => void
  removeLastMark: (cardId: string) => void
  clearMarks: (cardId: string) => void

  pushHistory: () => void
  undo: () => void
  redo: () => void

  focusCard: (id: string) => void
  clearFocus: () => void
  openLinkEditor: (id: string | null) => void
  openLightbox: (assetId: string | null) => void
  showToast: (text: string, kind?: 'info' | 'error') => void
  persistSoon: () => void
}

/** Zustand 官方 slices 模式：每个 slice 拿到完整的 immer set/get，只声明自己负责的 State 片段 */
export type StoreSlice<T> = StateCreator<State, [['zustand/immer', never]], [], T>
