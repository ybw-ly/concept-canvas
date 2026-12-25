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
import { saveProject } from '../../db'
import { saveLibraryFile } from '../../library'

// 防抖持久化（浏览器 IDB + 笔记库文件）
let saveTimer: ReturnType<typeof setTimeout> | null = null
export type PersistSlice = Pick<State, 'persistSoon'>

export const createPersistSlice: StoreSlice<PersistSlice> = (set, get) => ({
    persistSoon: () => {
      set({ dirty: true })
      if (saveTimer) clearTimeout(saveTimer)
      // 自适应防抖：全量双写（IDB + 笔记库）的代价随体积增长，
      // 图多的大笔记（资产 dataURL 总量 > 1.5MB）给长防抖，避免每次停顿都冻结；
      // 小笔记保持 450ms 快节奏。
      const pending = get().project
      let assetBytes = 0
      for (const data of Object.values(pending?.assets ?? {})) {
        if (typeof data === 'string') assetBytes += data.length
      }
      const delay = assetBytes > 1_500_000 ? 2_500 : 450
      const file = get().libraryFile
      saveTimer = setTimeout(async () => {
        const project = pending
        if (file !== get().libraryFile || project !== get().project) return
        let ok = true
        try {
          await saveProject(project)
        } catch {
          ok = false
          get().showToast('保存失败：浏览器存储不可用', 'error')
        }
        if (file) {
          try {
            await saveLibraryFile(file, project)
          } catch (e) {
            ok = false
            get().showToast(
              `笔记库保存失败：${(e as Error).message || '未知错误'}`,
              'error',
            )
          }
        }
        if (project === get().project && file === get().libraryFile) set({ dirty: !ok })
      }, delay)
    },
})
