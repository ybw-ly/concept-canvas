import { create } from 'zustand'
import { immer } from 'zustand/middleware/immer'
import type { State } from './types'
import { createUiSlice } from './slices/ui'
import { createProjectSlice } from './slices/project'
import { createCardsSlice } from './slices/cards'
import { createStorySlice } from './slices/story'
import { createHistorySlice } from './slices/history'
import { createPersistSlice } from './slices/persist'

export type { HistoryEntry, ViewMode, ReferenceTab, EntityDialogState, State } from './types'

// Zustand 官方推荐的 slices 模式：单一 store，按职责拆 slice 后组合
export const useStore = create<State>()(
  immer((...a) => ({
    ...createUiSlice(...a),
    ...createProjectSlice(...a),
    ...createCardsSlice(...a),
    ...createStorySlice(...a),
    ...createHistorySlice(...a),
    ...createPersistSlice(...a),
  })),
)
