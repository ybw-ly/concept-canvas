import { useEffect, useRef, useState } from 'react'
import { useReactFlow } from '@xyflow/react'
import { useStore } from '../store'
import type { Project } from '../types'
import { periodText } from '../types'
import { migrateV2 } from '../db'
import { createStarterProject } from '../seed'
import { exportCanvasPng, exportProjectJson, downloadText } from '../utils/export'
import { boardToJsonCanvas, isJsonCanvas, jsonCanvasToBoard } from '../utils/jsonCanvas'
import { SnapshotDialog } from './SnapshotDialog'
import type { LibraryItem } from '../library'

export function TopBar({
  onHelp,
  onOpenLibrary,
  onSearch,
}: {
  onHelp: () => void
  onOpenLibrary: () => void
  onSearch: () => void
}) {
  const project = useStore((s) => s.project)
  const dirty = useStore((s) => s.dirty)
  const activeBoardId = useStore((s) => s.activeBoardId)
  const renameProject = useStore((s) => s.renameProject)
  const hydrate = useStore((s) => s.hydrate)
  const newProject = useStore((s) => s.newProject)
  const persistSoon = useStore((s) => s.persistSoon)
  const showToast = useStore((s) => s.showToast)
  const view = useStore((s) => s.view)
  const setView = useStore((s) => s.setView)
  const openReferences = useStore((s) => s.openReferences)
  const importBoard = useStore((s) => s.importBoard)

  const { getNodes } = useReactFlow()
  const [name, setName] = useState(project.name)
  const [menuOpen, setMenuOpen] = useState(false)
  const [snapItem, setSnapItem] = useState<LibraryItem | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const libraryFile = useStore((s) => s.libraryFile)

  const board = project.boards.find((b) => b.id === activeBoardId)

  useEffect(() => setName(project.name), [project.id, project.name])

  useEffect(() => {
    if (!menuOpen) return
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [menuOpen])

  const commitName = () => {
    const v = name.trim()
    if (v && v !== project.name) renameProject(v)
    else setName(project.name)
  }

  const doCanvasJson = () => {
    setMenuOpen(false)
    if (!board) {
      showToast('当前没有可导出的画布', 'error')
      return
    }
    const doc = boardToJsonCanvas(board, project)
    const safe = `${project.name || '织'}-${board.name || '画布'}`.replace(/[\/:*?"<>|]/g, '_').slice(0, 80)
    downloadText(`${safe}.canvas`, JSON.stringify(doc, null, 2), 'application/json')
    showToast(`已导出 JSON Canvas（${doc.nodes.length} 节点 / ${doc.edges.length} 连线）`)
  }

  const doPng = async () => {
    setMenuOpen(false)
    if (view === 'story') {
      showToast('先打开原文与画布工作区，再导出 PNG', 'error')
      return
    }
    try {
      await exportCanvasPng(getNodes, `${project.name}-${board?.name ?? ''}`)
      showToast('已导出 PNG')
    } catch {
      showToast('导出失败：画布为空或浏览器不支持', 'error')
    }
  }

  const importProject = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as any
      if (isJsonCanvas(parsed)) {
        const base = file.name.replace(/\.(canvas|json)$/i, '') || '导入的画布'
        const board = jsonCanvasToBoard(parsed, base)
        importBoard(board)
        showToast(`已导入 JSON Canvas：${board.cards.length} 张卡 / ${board.links.length} 条连线`)
        return
      }
      let p: Project
      if (parsed?.version === 3 && Array.isArray(parsed.boards)) {
        p = parsed as Project
      } else if (parsed?.version === 2 && Array.isArray(parsed.boards)) {
        p = migrateV2(parsed)
      } else {
        throw new Error('bad version')
      }
      if (!p.assets) p.assets = {}
      hydrate(p)
      persistSoon()
      showToast('项目已导入')
    } catch {
      showToast('导入失败：不是有效的「织」项目文件', 'error')
    }
  }

  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-logo">
          <i />
          <i />
          <i />
        </span>
        <span className="brand-name">织</span>
      </div>

      <input
        className="project-name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={commitName}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        }}
        title="项目名称"
      />

      <div className="view-switch">
        <button
          className={view !== 'story' ? 'on' : ''}
          onClick={() => setView('study')}
        >
          原文 + 画布
        </button>
        <button
          className={view === 'story' ? 'on' : ''}
          onClick={() => setView('story')}
        >
          故事线
        </button>
      </div>

      <span className="board-pill">
        {board?.name ?? '画布'}
        {board && periodText(board) ? ` · ${periodText(board)}` : ''}
      </span>

      <div className="top-actions">
        <span className={`save-state${dirty ? ' dirty' : ''}`}>
          {dirty ? '保存中…' : '已保存'}
        </span>
        <button className="icon-btn" title="使用说明" onClick={onHelp}>
          ?
        </button>
        <button
          className="btn ghost sm"
          onClick={onSearch}
          title="全局搜索所有笔记（Ctrl+K）"
        >
          搜索
        </button>
        <button className="btn ghost sm" onClick={() => openReferences('terms')}>
          术语
        </button>
        <button className="btn ghost sm" onClick={onOpenLibrary}>
          笔记库
        </button>
        <button className="btn ghost sm" onClick={() => fileRef.current?.click()}>
          导入
        </button>
        <div className="menu-wrap" ref={menuRef}>
          <button className="btn primary sm" onClick={() => setMenuOpen((v) => !v)}>
            导出 ▾
          </button>
          {menuOpen && (
            <div className="menu">
              <button
                onClick={() => {
                  exportProjectJson(project)
                  setMenuOpen(false)
                  showToast('已导出项目备份')
                }}
              >
                JSON 备份（可再导入）
              </button>
              <button onClick={doCanvasJson}>当前画布导出 JSON Canvas (.canvas)</button>
              <button onClick={() => void doPng()}>当前画布导出 PNG</button>
              <button
                onClick={() => {
                  setMenuOpen(false)
                  if (!libraryFile) {
                    showToast('这份还在缓冲区：先在「笔记库」里选中/保存它，再导快照', 'error')
                    onOpenLibrary()
                    return
                  }
                  setSnapItem({
                    file: libraryFile,
                    name: project.name,
                    id: project.id,
                    boards: project.boards.length,
                    entities: project.entities.length,
                    updatedAt: project.updatedAt,
                    size: 0,
                  })
                }}
              >
                HTML 快照（发群里只读看）…
              </button>
              <div className="menu-sep" />
              <button
                onClick={() => {
                  if (confirm('载入示例「A 与 B 的五年」？当前项目请先导出备份。')) {
                    hydrate(createStarterProject())
                    persistSoon()
                  }
                  setMenuOpen(false)
                }}
              >
                载入示例：A 与 B 的五年
              </button>
              <button
                onClick={() => {
                  if (confirm('新建空项目？当前项目请先导出备份。')) newProject()
                  setMenuOpen(false)
                }}
              >
                新建空项目
              </button>
            </div>
          )}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".json,.canvas,application/json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void importProject(f)
            e.target.value = ''
          }}
        />
        {snapItem && <SnapshotDialog item={snapItem} onClose={() => setSnapItem(null)} />}
      </div>
    </header>
  )
}
