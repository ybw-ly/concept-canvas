import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from 'react'
import { useStore } from '../store'
import {
  bundleLibrary,
  deleteLibraryFile,
  formatLibrarySize,
  formatLibraryTime,
  libraryDownloadUrl,
  libraryInfo,
  listLibrary,
  normalizeProject,
  projectFileName,
  readLibraryFile,
  saveLibraryFile,
  uniqueFileName,
  type LibraryInfo,
  type LibraryItem,
} from '../library'
import { downloadText, exportProjectJson } from '../utils/export'
import type { ProjectTemplate } from '../types'
import { SnapshotDialog } from './SnapshotDialog'

export function LibraryDialog({ onClose }: { onClose: () => void }) {
  const currentFile = useStore((s) => s.libraryFile)
  const project = useStore((s) => s.project)

  const [items, setItems] = useState<LibraryItem[]>([])
  const [info, setInfo] = useState<LibraryInfo | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [query, setQuery] = useState('')
  const [template, setTemplate] = useState<ProjectTemplate>('blank')
  const [dragging, setDragging] = useState(false)
  const [snapItem, setSnapItem] = useState<LibraryItem | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const refresh = useCallback(async () => {
    setLoading(true)
    setError('')
    const i = await libraryInfo()
    if (!i) {
      setInfo(null)
      setItems([])
      setError('笔记库需要桌面版启动器才能使用（launcher/server.cjs）。')
      setLoading(false)
      return
    }
    setInfo(i)
    try {
      setItems(await listLibrary())
    } catch (e) {
      setError(`读取笔记库失败：${(e as Error).message}`)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const openProject = async (it: LibraryItem) => {
    setBusy(it.file)
    setError('')
    try {
      const p = await readLibraryFile(it.file)
      const st = useStore.getState()
      st.setLibraryFile(it.file)
      st.hydrate(p)
      localStorage.setItem('weave:library:last', it.file)
      onClose()
    } catch (e) {
      setError(`打开失败：${(e as Error).message}`)
    } finally {
      setBusy('')
    }
  }

  const createProject = async () => {
    const name = window.prompt('新笔记名称', '未命名笔记')?.trim()
    if (!name) return
    setBusy('__new__')
    setError('')
    try {
      const st = useStore.getState()
      st.newProject(template)
      st.renameProject(name)
      const file = uniqueFileName(
        projectFileName(name),
        items.map((i) => i.file),
      )
      st.setLibraryFile(file)
      await saveLibraryFile(file, useStore.getState().project)
      localStorage.setItem('weave:library:last', file)
      setNotice('已新建并保存到笔记库')
      await refresh()
    } catch (e) {
      setError(`新建失败：${(e as Error).message}`)
    } finally {
      setBusy('')
    }
  }

  const importFiles = async (files: File[]) => {
    const jsons = files.filter((f) => /\.json$/i.test(f.name))
    if (!jsons.length) {
      setError('请选择 .json / .weave.json 文件')
      return
    }
    setBusy('__import__')
    setError('')
    setNotice('')
    const existing = items.map((i) => i.file)
    let ok = 0
    let duplicates = 0
    const seen = new Set(items.map(i => i.id))
    for (const f of jsons) {
      try {
        const parsed = JSON.parse(await f.text())
        const p = normalizeProject(parsed)
        if (p.id?.startsWith('jingwei_') && seen.has(p.id)) { duplicates++; continue }
        const file = uniqueFileName(
          projectFileName(p.name || f.name.replace(/\.json$/i, '')),
          existing,
        )
        existing.push(file)
        await saveLibraryFile(file, p)
        seen.add(p.id)
        ok++
      } catch (e) {
        setError(`导入 ${f.name} 失败：${(e as Error).message}`)
      }
    }
    await refresh()
    setBusy('')
    if (duplicates) setNotice('已跳过重复的经纬项目 ' + duplicates + ' 个')
    if (ok) setNotice(`已导入 ${ok} 个笔记`)
  }

  const removeProject = async (it: LibraryItem) => {
    if (!window.confirm(`删除「${it.name}」？\n文件会移到笔记库的 .trash 目录，可手动恢复。`)) {
      return
    }
    setBusy(it.file)
    setError('')
    try {
      await deleteLibraryFile(it.file)
      if (useStore.getState().libraryFile === it.file) {
        useStore.getState().setLibraryFile(null)
        localStorage.removeItem('weave:library:last')
      }
      await refresh()
      setNotice('已删除（可在 .trash 找回）')
    } catch (e) {
      setError(`删除失败：${(e as Error).message}`)
    } finally {
      setBusy('')
    }
  }

  const downloadOne = (it: LibraryItem) => {
    const a = document.createElement('a')
    a.href = libraryDownloadUrl(it.file)
    a.download = it.file.split('/').pop() || 'note.weave.json'
    document.body.appendChild(a)
    a.click()
    a.remove()
  }

  const exportCurrent = () => {
    const st = useStore.getState()
    if (st.libraryFile) {
      downloadOne({
        file: st.libraryFile,
        name: st.project.name,
        id: st.project.id,
        boards: st.project.boards.length,
        entities: st.project.entities.length,
        updatedAt: st.project.updatedAt,
        size: 0,
      })
      return
    }
    exportProjectJson(st.project)
    setNotice('已导出当前项目 JSON')
  }

  const exportAll = async () => {
    setBusy('__export__')
    setError('')
    try {
      const bundle = await bundleLibrary()
      const stamp = new Date().toISOString().slice(0, 10)
      downloadText(
        `weave-library-${stamp}.json`,
        JSON.stringify(bundle, null, 2),
        'application/json',
      )
      setNotice(`已导出 ${bundle.projects?.length ?? 0} 个笔记`)
    } catch (e) {
      setError(`导出失败：${(e as Error).message}`)
    } finally {
      setBusy('')
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return items
    return items.filter((it) =>
      `${it.name} ${it.file}`.toLowerCase().includes(q),
    )
  }, [items, query])

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    void importFiles(Array.from(e.dataTransfer.files))
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="modal library-modal">
        <div className="modal-head">
          <h2>笔记库</h2>
          {info && <span className="library-root">{info.root}</span>}
          <button className="icon-btn" onClick={onClose} title="关闭">
            ×
          </button>
        </div>

        <div className="modal-body library-body">
          <div className="library-toolbar">
            <input
              className="library-search"
              placeholder="搜索笔记…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button className="btn sm" onClick={() => void refresh()} disabled={loading}>
              刷新
            </button>
            <select
              className="library-template"
              value={template}
              onChange={(e) => setTemplate(e.target.value as ProjectTemplate)}
              title="选择新笔记的推荐数据结构"
            >
              <option value="blank">空白结构</option>
              <option value="investigation">线索调查结构</option>
            </select>
            <button
              className="btn sm primary"
              onClick={() => void createProject()}
              disabled={!!busy || !info}
            >
              新建
            </button>
            <button
              className="btn sm"
              onClick={() => fileRef.current?.click()}
              disabled={!!busy || !info}
            >
              导入
            </button>
            <button
              className="btn sm"
              onClick={() => void exportAll()}
              disabled={!!busy || !info}
            >
              导出全部
            </button>
          </div>

          {error && <div className="library-error">{error}</div>}
          {notice && <div className="library-notice">{notice}</div>}

          <div
            className={`library-drop${dragging ? ' on' : ''}`}
            onDragOver={(e) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
          >
            {loading ? (
              <div className="library-empty">正在读取笔记库…</div>
            ) : filtered.length === 0 ? (
              <div className="library-empty">
                {items.length === 0
                  ? '笔记库还是空的。点「新建」或把 .weave.json 拖进来。'
                  : '没有匹配的笔记。'}
              </div>
            ) : (
              <div className="library-list">
                {filtered.map((it) => {
                  const active = currentFile === it.file
                  return (
                    <div
                      key={it.file}
                      className={`library-item${active ? ' current' : ''}`}
                      onClick={() => void openProject(it)}
                    >
                      <div className="library-item-main">
                        <div className="library-item-title">
                          {it.name}
                          {active && <span className="library-badge">当前</span>}
                        </div>
                        <div className="library-item-sub">
                          {it.file} · {formatLibraryTime(it.updatedAt)} ·{' '}
                          {it.boards} 画布 · {formatLibrarySize(it.size)}
                        </div>
                      </div>
                      <div
                        className="library-item-actions"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          className="btn xs"
                          onClick={() => setSnapItem(it)}
                          disabled={!info}
                          title="导出只读 HTML 快照，发群里给大家看（带机审）"
                        >
                          HTML快照
                        </button>
                        <button className="btn xs" onClick={() => downloadOne(it)}>
                          导出
                        </button>
                        <button
                          className="btn xs danger"
                          onClick={() => void removeProject(it)}
                          disabled={busy === it.file}
                        >
                          删除
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        <div className="modal-foot">
          <span className="library-count">
            {items.length} 个笔记
            {project.name ? ` · 当前「${project.name}」` : ''}
          </span>
          <div className="foot-spacer" />
          <button className="btn sm" onClick={exportCurrent} disabled={!info}>
            导出当前
          </button>
          <button className="btn sm" onClick={onClose}>
            关闭
          </button>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          multiple
          hidden
          onChange={(e) => {
            void importFiles(Array.from(e.target.files ?? []))
            e.target.value = ''
          }}
        />

        {snapItem && <SnapshotDialog item={snapItem} onClose={() => setSnapItem(null)} />}
      </div>
    </div>
  )
}
