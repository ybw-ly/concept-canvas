import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../store'
import type { Board, Card, SourcePassage } from '../types'
import { Canvas } from './Canvas'
import { DocumentReader } from './DocumentReader'
import { Sidebar } from './Sidebar'

function CanvasWorkspace() {
  return (
    <div className="study-canvas-workspace">
      <Sidebar embedded />
      <div className="study-canvas">
        <Canvas embedded />
      </div>
    </div>
  )
}

type ReadingMode = 'bilingual' | 'original' | 'translation'
interface LinkedCard { card: Card; board: Board }

function LegacyStudyView() {
  const project = useStore((s) => s.project)
  const activeSourceId = useStore((s) => s.activeSourceId)
  const sourceFocusSeq = useStore((s) => s.sourceFocusSeq)
  const showSource = useStore((s) => s.showSource)
  const openReferences = useStore((s) => s.openReferences)
  const addCardFromSource = useStore((s) => s.addCardFromSource)
  const setActiveBoard = useStore((s) => s.setActiveBoard)
  const focusCard = useStore((s) => s.focusCard)

  const [work, setWork] = useState('')
  const [mode, setMode] = useState<ReadingMode>('bilingual')
  const [query, setQuery] = useState('')

  const works = useMemo(() => {
    const groups = new Map<string, SourcePassage[]>()
    project.sources.forEach((source, index) => {
      const order = source.order ?? Number(source.locator.match(/\d+/)?.[0] ?? index)
      const rows = groups.get(source.work) ?? []
      rows.push({ ...source, order })
      groups.set(source.work, rows)
    })
    for (const rows of groups.values()) rows.sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    return [...groups.entries()].map(([name, rows]) => ({ name, rows }))
  }, [project.sources])

  const currentWork = works.find((item) => item.name === work) ?? works[0]
  const hasTranslations = currentWork?.rows.some((source) => source.translation) ?? false
  const paragraphs = useMemo(() => {
    const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
    return (currentWork?.rows ?? []).filter((source) => {
      const text = `${source.locator} ${source.original} ${source.translation}`.toLocaleLowerCase()
      return words.every((word) => text.includes(word))
    })
  }, [currentWork, query])

  const linkedCards = useMemo(() => {
    const map = new Map<string, LinkedCard[]>()
    for (const board of project.boards) {
      for (const card of board.cards) {
        for (const sourceId of card.sourceIds ?? []) {
          const rows = map.get(sourceId) ?? []
          rows.push({ card, board })
          map.set(sourceId, rows)
        }
      }
    }
    return map
  }, [project.boards])

  useEffect(() => {
    if (!activeSourceId) return
    const source = project.sources.find((item) => item.id === activeSourceId)
    if (!source) return
    setWork(source.work)
    setQuery('')
    const timer = window.setTimeout(() => {
      document.getElementById(`source-${activeSourceId}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }, 80)
    return () => clearTimeout(timer)
  }, [activeSourceId, sourceFocusSeq, project.sources])

  const openCard = ({ card, board }: LinkedCard) => {
    setActiveBoard(board.id)
    focusCard(card.id)
  }

  if (!project.sources.length) {
    return (
      <div className="study-empty">
        <span className="source-kicker">原文主轴</span>
        <h2>从原文开始，而不是从空白卡片开始</h2>
        <p>导入原文后，每一段都会成为画布锚点。你可以只导入原文，再补译文；也可以导入带相同段落标记的双语文件。</p>
        <button className="btn primary" onClick={() => openReferences('sources')}>导入原文</button>
      </div>
    )
  }

  return (
    <div className="study-view">
      <section className="source-reader">
        <div className="source-reader-head">
          <div className="source-reader-title">
            <span className="source-kicker">原文主轴</span>
            <select value={currentWork?.name ?? ''} onChange={(event) => setWork(event.target.value)} title="切换作品">
              {works.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
            </select>
          </div>
          <button className="btn ghost xs" onClick={() => openReferences('sources')}>管理 / 导入</button>
        </div>
        <div className="source-reader-tools">
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="在原文与译文中查找…" />
          <div className="reading-modes">
            {([
              ['bilingual', '对照'],
              ['original', '原文'],
              ['translation', '译文'],
            ] as const).map(([id, label]) => (
              <button key={id} className={mode === id ? 'on' : ''} onClick={() => setMode(id)}>{label}</button>
            ))}
          </div>
        </div>
        <div className="source-document">
          {paragraphs.length === 0 ? (
            <div className="reference-empty">没有匹配的原文段落。</div>
          ) : paragraphs.map((source) => {
            const linked = linkedCards.get(source.id) ?? []
            const active = activeSourceId === source.id
            return (
              <article
                id={`source-${source.id}`}
                key={source.id}
                className={`source-paragraph${active ? ' active' : ''}${linked.length ? ' has-notes' : ''}`}
                onClick={() => showSource(source.id)}
              >
                <div className="source-anchor-row">
                  <span className="source-anchor">{source.locator || `第 ${(source.order ?? 0) + 1} 段`}</span>
                  {linked.length > 0 && <span className="source-note-count">{linked.length} 张笔记</span>}
                  <button
                    className="source-make-card"
                    onClick={(event) => {
                      event.stopPropagation()
                      showSource(source.id)
                      addCardFromSource(source.id)
                    }}
                  >
                    ＋ 笔记卡
                  </button>
                </div>
                {mode !== 'translation' && <div className="source-original">{source.original || '（此段暂无原文）'}</div>}
                {mode !== 'original' && (mode === 'translation' || hasTranslations) && (
                  <div className={`source-translation${source.translation ? '' : ' missing'}`}>
                    {source.translation || '译文尚未补充；原文锚点已经可以使用。'}
                  </div>
                )}
                {linked.length > 0 && (
                  <div className="source-linked-cards">
                    {linked.map((item) => (
                      <button key={item.card.id} onClick={(event) => { event.stopPropagation(); openCard(item) }}>
                        {item.board.name} · 定位卡片 →
                      </button>
                    ))}
                  </div>
                )}
              </article>
            )
          })}
        </div>
        <div className="source-reader-foot">
          {currentWork?.rows.length ?? 0} 个原文锚点 · {currentWork?.rows.reduce((sum, source) => sum + (linkedCards.get(source.id)?.length ?? 0), 0) ?? 0} 张关联卡片
        </div>
      </section>
      <CanvasWorkspace />
    </div>
  )
}


export function StudyView() {
  const project = useStore((s) => s.project)
  const [split, setSplit] = useState(50)

  if (project.sources.length && !project.documentIds.length) return <LegacyStudyView />

  const startResize = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    const width = event.currentTarget.parentElement?.getBoundingClientRect().width ?? 1
    const startX = event.clientX
    const startSplit = split
    const onMove = (move: PointerEvent) => {
      const next = startSplit + ((move.clientX - startX) / width) * 100
      setSplit(Math.max(35, Math.min(65, next)))
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  return (
    <div className="study-view direct">
      <div className="study-document-pane" style={{ flexBasis: `${split}%` }}>
        <DocumentReader />
      </div>
      <div
        className="study-resizer"
        role="separator"
        aria-label="拖动调整原文与画布宽度"
        title="拖动调整宽度；双击恢复左右各半"
        tabIndex={0}
        onPointerDown={startResize}
        onDoubleClick={() => setSplit(50)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') setSplit((value) => Math.max(35, value - 3))
          if (event.key === 'ArrowRight') setSplit((value) => Math.min(65, value + 3))
        }}
      />
      <CanvasWorkspace />
    </div>
  )
}
