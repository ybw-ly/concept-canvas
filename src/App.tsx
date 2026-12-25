import { useEffect, useState } from 'react'
import { ReactFlowProvider } from '@xyflow/react'
import { DiffDialog } from './components/DiffDialog'
import { EntityDialog } from './components/EntityDialog'
import { EntityPanel } from './components/EntityPanel'
import { GlobalSearchDialog } from './components/GlobalSearchDialog'
import { HelpDialog } from './components/HelpDialog'
import { LibraryDialog } from './components/LibraryDialog'
import { Lightbox } from './components/Lightbox'
import { LinkDialog } from './components/LinkDialog'
import { PeriodDialog } from './components/PeriodDialog'
import { ReferenceDialog } from './components/ReferenceDialog'
import { Sidebar } from './components/Sidebar'
import { StoryEdgeDialog } from './components/StoryEdgeDialog'
import { StoryView } from './components/StoryView'
import { StudyView } from './components/StudyView'
import { TopBar } from './components/TopBar'
import { loadProject } from './db'
import { readLibraryFile } from './library'
import { createStarterProject } from './seed'
import { useStore } from './store'

export default function App() {
  const ready = useStore((s) => s.ready)
  const toast = useStore((s) => s.toast)
  const hydrate = useStore((s) => s.hydrate)
  const editingLinkId = useStore((s) => s.editingLinkId)
  const lightboxAssetId = useStore((s) => s.lightboxAssetId)
  const view = useStore((s) => s.view)
  const periodDialogBoardId = useStore((s) => s.periodDialogBoardId)
  const diffPair = useStore((s) => s.diffPair)
  const entityPanelId = useStore((s) => s.entityPanelId)
  const entityDialog = useStore((s) => s.entityDialog)
  const editingStoryEdgeId = useStore((s) => s.editingStoryEdgeId)
  const referenceDialog = useStore((s) => s.referenceDialog)
  const [helpOpen, setHelpOpen] = useState(false)
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)

  // 全局搜索：Ctrl / ⌘ + K
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearchOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    let alive = true
    void (async () => {
      const saved = await loadProject()
      if (!alive) return
      const last = localStorage.getItem('weave:library:last')
      if (last) {
        try {
          const p = await readLibraryFile(last)
          if (!alive) return
          useStore.getState().setLibraryFile(last)
          hydrate(p)
          return
        } catch {
          localStorage.removeItem('weave:library:last')
        }
      }
      hydrate(saved ?? createStarterProject())
    })()
    return () => {
      alive = false
    }
  }, [hydrate])

  if (!ready) {
    return (
      <div className="boot">
        <div className="boot-mark">
          <span />
          <span />
          <span />
          <span />
        </div>
        <p>正在铺开画布…</p>
      </div>
    )
  }

  return (
    <ReactFlowProvider>
      <div className="app">
        <TopBar
          onHelp={() => setHelpOpen(true)}
          onOpenLibrary={() => setLibraryOpen(true)}
          onSearch={() => setSearchOpen(true)}
        />
        <div className="body">
          {view === 'story' && <Sidebar />}
          <main className="stage">
            {view === 'story' ? <StoryView /> : <StudyView />}
          </main>
        </div>
        {editingLinkId && <LinkDialog key={editingLinkId} />}
        {editingStoryEdgeId && (
          <StoryEdgeDialog key={editingStoryEdgeId} />
        )}
        {lightboxAssetId && <Lightbox />}
        {periodDialogBoardId && (
          <PeriodDialog key={periodDialogBoardId} />
        )}
        {diffPair && (
          <DiffDialog key={`${diffPair.from}-${diffPair.to}`} />
        )}
        {entityPanelId && <EntityPanel key={entityPanelId} />}
        {entityDialog && (
          <EntityDialog
            key={
              entityDialog.mode === 'card'
                ? `card-${entityDialog.cardId}`
                : 'new'
            }
          />
        )}
        {helpOpen && <HelpDialog onClose={() => setHelpOpen(false)} />}
        {libraryOpen && (
          <LibraryDialog onClose={() => setLibraryOpen(false)} />
        )}
        {searchOpen && <GlobalSearchDialog onClose={() => setSearchOpen(false)} />}
        {referenceDialog && <ReferenceDialog />}
        {toast && <div className={`toast ${toast.kind}`}>{toast.text}</div>}
      </div>
    </ReactFlowProvider>
  )
}
