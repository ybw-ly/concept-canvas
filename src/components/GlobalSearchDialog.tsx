import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import {
  readLibraryFile,
  searchLibrary,
  type LibrarySearchItem,
  type LibrarySearchMatch,
} from '../library'
import { useStore } from '../store'
import { searchProject } from '../utils/search'

const KIND_LABEL: Record<string, string> = {
  note: '笔记',
  board: '画布',
  card: '卡片',
  entity: '实体',
  link: '关系',
  story: '故事线',
}

/** 当前项目不在笔记库里时用的占位文件名 */
const BUFFER_FILE = '__buffer__'

function Highlight({ text, terms }: { text: string; terms: string[] }) {
  if (!terms.length) return <>{text}</>
  const lower = new Set(terms)
  const re = new RegExp(`(${terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi')
  return (
    <>
      {text.split(re).map((part, i) =>
        lower.has(part.toLowerCase()) ? <mark key={i}>{part}</mark> : part,
      )}
    </>
  )
}

export function GlobalSearchDialog({ onClose }: { onClose: () => void }) {
  const project = useStore((s) => s.project)
  const libraryFile = useStore((s) => s.libraryFile)

  const [q, setQ] = useState('')
  const [items, setItems] = useState<LibrarySearchItem[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [tookMs, setTookMs] = useState<number | null>(null)
  const [active, setActive] = useState(0)
  const seqRef = useRef(0)
  const inputRef = useRef<HTMLInputElement>(null)

  const terms = useMemo(
    () => q.trim().toLowerCase().split(/\s+/).filter(Boolean),
    [q],
  )

  const rows = useMemo(
    () => items.flatMap((item) => item.matches.map((match) => ({ item, match }))),
    [items],
  )

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // 关键词变化 → 防抖搜索；当前笔记用内存里的最新内容，其余走笔记库
  useEffect(() => {
    const query = q.trim()
    if (!query) {
      seqRef.current += 1
      setItems([])
      setError('')
      setLoading(false)
      setTookMs(null)
      return
    }
    const seq = ++seqRef.current
    setLoading(true)
    setError('')
    const timer = setTimeout(() => {
      void (async () => {
        const localMatches = searchProject(project, query)
        const local: LibrarySearchItem | null = localMatches.length
          ? {
              file: libraryFile ?? BUFFER_FILE,
              name: project.name,
              updatedAt: project.updatedAt,
              count: localMatches.length,
              matches: localMatches,
            }
          : null

        let serverItems: LibrarySearchItem[] = []
        try {
          const res = await searchLibrary(query)
          if (seq !== seqRef.current) return
          setTookMs(res.tookMs ?? null)
          serverItems = res.items.filter((it) => it.file !== libraryFile)
        } catch (e) {
          if (seq !== seqRef.current) return
          setError(
            `搜索笔记库失败：${(e as Error).message || '未知错误'}（仅显示当前笔记）`,
          )
          setTookMs(null)
        }

        const merged = [...(local ? [local] : []), ...serverItems]
        setItems(merged)
        setActive(0)
        setLoading(false)
      })()
    }, 180)
    return () => clearTimeout(timer)
  }, [q, project, libraryFile])

  useEffect(() => {
    const el = document.querySelector<HTMLElement>(`[data-search-idx="${active}"]`)
    el?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const openMatch = async (item: LibrarySearchItem, match: LibrarySearchMatch) => {
    const st = useStore.getState()
    const needLoad = item.file !== BUFFER_FILE && item.file !== st.libraryFile
    if (needLoad) {
      try {
        const p = await readLibraryFile(item.file)
        const cur = useStore.getState()
        cur.hydrate(p)
        cur.setLibraryFile(item.file)
        localStorage.setItem('weave:library:last', item.file)
      } catch (e) {
        setError(`打开「${item.name}」失败：${(e as Error).message || '未知错误'}`)
        return
      }
    }

    const cur = useStore.getState()
    if (match.type === 'entity' && match.id) {
      cur.openEntityPanel(match.id)
    } else if (match.type === 'card' && match.boardId && match.id) {
      cur.setActiveBoard(match.boardId)
      cur.setView('canvas')
      cur.focusCard(match.id)
    } else if (match.type === 'link' && match.boardId && match.id) {
      cur.setActiveBoard(match.boardId)
      cur.setView('canvas')
      cur.openLinkEditor(match.id)
    } else if (match.type === 'board' && match.boardId) {
      cur.setActiveBoard(match.boardId)
      cur.setView('canvas')
    } else if (match.type === 'story') {
      cur.setView('story')
    }
    onClose()
  }

  const onInputKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((i) => Math.min(i + 1, Math.max(rows.length - 1, 0)))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter') {
      const row = rows[active]
      if (row) {
        e.preventDefault()
        void openMatch(row.item, row.match)
      }
    }
  }

  let rowIndex = -1

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="modal search-modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="search-bar">
          <span className="search-icon">⌕</span>
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onInputKeyDown}
            placeholder="搜索所有笔记：卡片、实体、关系、画布、故事线…"
            spellCheck={false}
          />
          {q && (
            <button className="icon-btn" onClick={() => setQ('')} title="清空">
              ×
            </button>
          )}
          <button className="icon-btn" onClick={onClose} title="关闭">
            ×
          </button>
        </div>

        <div className="search-results">
          {!q.trim() ? (
            <div className="search-empty">
              输入关键词，跨全部笔记搜索。
              <span>多个词用空格分隔，结果要求全部命中。</span>
            </div>
          ) : loading ? (
            <div className="search-empty">搜索中…</div>
          ) : error && rows.length === 0 ? (
            <div className="search-empty error">{error}</div>
          ) : rows.length === 0 ? (
            <div className="search-empty">没有找到与「{q.trim()}」相关的内容。</div>
          ) : (
            <>
              {error && <div className="search-warn">{error}</div>}
              {items.map((item) => (
                <div className="search-note" key={item.file}>
                  <div className="search-note-head">
                    <span className="search-note-name">{item.name || '未命名笔记'}</span>
                    <span className="search-note-path">
                      {item.file === BUFFER_FILE ? '当前笔记（未存入笔记库）' : item.file}
                    </span>
                    <span className="search-note-count">
                      {(item.count ?? item.matches.length) > item.matches.length
                        ? `${item.matches.length} / ${item.count}`
                        : item.matches.length}
                    </span>
                  </div>
                  {item.matches.map((match) => {
                    rowIndex += 1
                    const idx = rowIndex
                    return (
                      <button
                        key={`${item.file}-${match.type}-${match.id ?? match.title}-${idx}`}
                        data-search-idx={idx}
                        className={`search-match${idx === active ? ' active' : ''}`}
                        onMouseEnter={() => setActive(idx)}
                        onClick={() => void openMatch(item, match)}
                      >
                        <span className={`search-kind k-${match.type}`}>
                          {KIND_LABEL[match.type] ?? match.type}
                        </span>
                        <span className="search-match-main">
                          <span className="search-match-line">
                            <span className="search-match-title">
                              <Highlight text={match.title} terms={terms} />
                            </span>
                            {match.boardName && match.type !== 'board' && (
                              <span className="search-match-board">{match.boardName}</span>
                            )}
                          </span>
                          {match.snippet && (
                            <span className="search-match-snippet">
                              <Highlight text={match.snippet} terms={terms} />
                            </span>
                          )}
                        </span>
                      </button>
                    )
                  })}
                </div>
              ))}
            </>
          )}
        </div>

        <div className="modal-foot search-foot">
          <span className="search-hint">
            <kbd>↑</kbd>
            <kbd>↓</kbd> 选择 · <kbd>Enter</kbd> 打开 · <kbd>Esc</kbd> 关闭
          </span>
          <div className="foot-spacer" />
          <span className="library-count">
            {rows.length} 处命中
            {items.length > 1 ? ` · ${items.length} 篇笔记` : ''}
            {tookMs !== null ? ` · ${tookMs}ms` : ''}
          </span>
        </div>
      </div>
    </div>
  )
}
