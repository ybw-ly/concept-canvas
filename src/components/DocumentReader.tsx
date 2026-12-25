import { useEffect, useMemo, useRef, useState } from 'react'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist'
import { documentFileUrl, listDocuments, registerDocument, type ElectronicDocument } from '../documents'
import { useStore } from '../store'

function normalized(value: string) {
  return value.replace(/\s+/g, '').toLocaleLowerCase()
}

interface PdfOutlineItem {
  title: string
  dest: string | any[] | null
  items: PdfOutlineItem[]
}

function DocumentOutline({
  items,
  depth = 0,
  onOpen,
}: {
  items: PdfOutlineItem[]
  depth?: number
  onOpen: (item: PdfOutlineItem) => void
}) {
  return items.map((item, index) => (
    <div key={`${depth}-${index}-${item.title}`}>
      <button
        className="document-outline-item"
        style={{ paddingLeft: 10 + depth * 14 }}
        disabled={!item.dest}
        title={item.dest ? item.title : `${item.title}（无页码链接）`}
        onClick={() => onOpen(item)}
      >
        {item.title}
      </button>
      {item.items.length > 0 && <DocumentOutline items={item.items} depth={depth + 1} onOpen={onOpen} />}
    </div>
  ))
}

export function DocumentReader() {
  const project = useStore((s) => s.project)
  const activeDocumentId = useStore((s) => s.activeDocumentId)
  const activeDocumentPage = useStore((s) => s.activeDocumentPage)
  const activeDocumentQuote = useStore((s) => s.activeDocumentQuote)
  const documentFocusSeq = useStore((s) => s.documentFocusSeq)
  const showDocument = useStore((s) => s.showDocument)
  const attachDocument = useStore((s) => s.attachDocument)
  const addCardFromDocument = useStore((s) => s.addCardFromDocument)
  const showToast = useStore((s) => s.showToast)

  const [documents, setDocuments] = useState<ElectronicDocument[]>([])
  const [libraryError, setLibraryError] = useState('')
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null)
  const [outline, setOutline] = useState<PdfOutlineItem[] | null>(null)
  const [outlineOpen, setOutlineOpen] = useState(true)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [zoom, setZoom] = useState(1)
  const [viewportWidth, setViewportWidth] = useState(0)
  const [showAdd, setShowAdd] = useState(false)
  const [path, setPath] = useState('')
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const textLayerRef = useRef<HTMLDivElement>(null)
  const viewportRef = useRef<HTMLDivElement>(null)

  const attached = useMemo(
    () => project.documentIds.map((id) => documents.find((doc) => doc.id === id)).filter((doc): doc is ElectronicDocument => Boolean(doc)),
    [documents, project.documentIds],
  )
  const current = attached.find((doc) => doc.id === activeDocumentId) ?? attached[0]
  const pageNumber = Math.min(Math.max(1, activeDocumentPage), pdf?.numPages ?? Math.max(1, activeDocumentPage))

  useEffect(() => {
    void listDocuments().then(setDocuments).catch((reason) => setLibraryError((reason as Error).message))
  }, [project.id])

  useEffect(() => {
    if (!current) {
      setPdf(null)
      setOutline(null)
      return
    }
    let alive = true
    let loaded: PDFDocumentProxy | null = null
    let loadingTask: PDFDocumentLoadingTask | null = null
    setLoading(true)
    setError('')
    setPdf(null)
    setOutline(null)
    void (async () => {
      try {
        const pdfjs = await import('pdfjs-dist')
        pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
        loadingTask = pdfjs.getDocument({ url: documentFileUrl(current.id) })
        loaded = await loadingTask.promise
        if (!alive) {
          void loadingTask.destroy()
          return
        }
        setPdf(loaded)
        void loaded.getOutline().then((items) => {
          if (alive) setOutline(items)
        }).catch(() => {
          if (alive) setOutline(null)
        })
        if (activeDocumentPage > loaded.numPages) {
          showDocument({ documentId: current.id, page: loaded.numPages })
        }
      } catch (reason) {
        if (alive) setError(`电子书打开失败：${(reason as Error).message || '未知错误'}`)
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => {
      alive = false
      if (loadingTask) void loadingTask.destroy()
    }
  }, [current?.id])

  useEffect(() => {
    const element = viewportRef.current
    if (!element || !current) return
    const update = () => setViewportWidth(element.clientWidth)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [current?.id, outlineOpen])

  useEffect(() => {
    if (!pdf || !current || !canvasRef.current || !textLayerRef.current || !viewportRef.current) return
    let alive = true
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null
    setError('')
    void (async () => {
      try {
        const page = await pdf.getPage(pageNumber)
        if (!alive) return
        const canvas = canvasRef.current!
        const textLayer = textLayerRef.current!
        const availableWidth = Math.max(260, (viewportWidth || viewportRef.current!.clientWidth) - 42)
        const base = page.getViewport({ scale: 1 })
        const scale = (availableWidth / base.width) * zoom
        const viewport = page.getViewport({ scale })
        const outputScale = window.devicePixelRatio || 1
        canvas.width = Math.floor(viewport.width * outputScale)
        canvas.height = Math.floor(viewport.height * outputScale)
        canvas.style.width = `${Math.floor(viewport.width)}px`
        canvas.style.height = `${Math.floor(viewport.height)}px`
        textLayer.style.width = `${Math.floor(viewport.width)}px`
        textLayer.style.height = `${Math.floor(viewport.height)}px`
        textLayer.replaceChildren()
        renderTask = page.render({
          canvas,
          canvasContext: canvas.getContext('2d')!,
          viewport,
          transform: outputScale === 1 ? undefined : [outputScale, 0, 0, outputScale, 0, 0],
        })
        await renderTask.promise
        if (!alive) return
        const pdfjs = await import('pdfjs-dist')
        const content = await page.getTextContent()
        const quote = normalized(activeDocumentQuote)
        for (const item of content.items) {
          if (!('str' in item) || !item.str) continue
          const transform = pdfjs.Util.transform(viewport.transform, item.transform)
          const fontHeight = Math.hypot(transform[2], transform[3])
          if (!fontHeight) continue
          const span = document.createElement('span')
          span.textContent = item.str
          span.style.left = `${transform[4]}px`
          span.style.top = `${transform[5] - fontHeight}px`
          span.style.fontSize = `${fontHeight}px`
          span.style.width = `${item.width * scale}px`
          const itemText = normalized(item.str)
          if (quote && itemText.length > 1 && (quote.includes(itemText) || itemText.includes(quote))) {
            span.classList.add('source-hit')
          }
          textLayer.appendChild(span)
        }
      } catch (reason) {
        if (alive && (reason as Error)?.name !== 'RenderingCancelledException') {
          setError(`页面渲染失败：${(reason as Error).message || '未知错误'}`)
        }
      }
    })()
    return () => {
      alive = false
      renderTask?.cancel()
    }
  }, [pdf, current?.id, pageNumber, zoom, activeDocumentQuote, documentFocusSeq, viewportWidth])

  const openOutline = async (item: PdfOutlineItem) => {
    if (!pdf || !current || !item.dest) return
    try {
      const destination = typeof item.dest === 'string'
        ? await pdf.getDestination(item.dest)
        : item.dest
      if (!destination?.[0]) return
      const pageIndex = await pdf.getPageIndex(destination[0])
      showDocument({ documentId: current.id, page: pageIndex + 1 })
    } catch {
      showToast('这个目录条目无法定位到页面', 'error')
    }
  }

  const register = async () => {
    if (!path.trim()) {
      setLibraryError('请填写 PDF 的完整本机路径。')
      return
    }
    setBusy(true)
    setLibraryError('')
    try {
      const doc = await registerDocument(path.trim(), title.trim())
      setDocuments((rows) => rows.some((row) => row.id === doc.id) ? rows : [...rows, doc])
      attachDocument(doc.id)
      setPath('')
      setTitle('')
      setShowAdd(false)
    } catch (reason) {
      setLibraryError((reason as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const makeCard = (withSelection: boolean) => {
    if (!current) return
    let quote = ''
    if (withSelection) {
      const selection = window.getSelection()
      quote = selection?.toString().replace(/\s+/g, ' ').trim() ?? ''
      if (!quote || !selection?.anchorNode || !textLayerRef.current?.contains(selection.anchorNode)) {
        showToast('请先在当前 PDF 页上选中一段原文', 'error')
        return
      }
    }
    const anchor = { documentId: current.id, page: pageNumber, quote }
    addCardFromDocument(anchor)
    showDocument(anchor)
    showToast(quote ? '已从选区建卡；点卡片可回到这里' : '已从当前页建卡')
  }

  return (
    <section className="document-reader">
      <div className="document-reader-head">
        <div>
          <span className="source-kicker">电子书原文</span>
          {current && (
            <select value={current.id} onChange={(event) => showDocument({ documentId: event.target.value, page: 1 })}>
              {attached.map((doc) => <option key={doc.id} value={doc.id}>{doc.title}</option>)}
            </select>
          )}
        </div>
        <div className="document-head-actions">
          {current && (
            <button
              className={`btn ghost xs${outlineOpen ? ' on' : ''}`}
              onClick={() => setOutlineOpen((value) => !value)}
              aria-pressed={outlineOpen}
            >
              目录
            </button>
          )}
          <button className="btn ghost xs" onClick={() => setShowAdd((value) => !value)}>添加 PDF</button>
        </div>
      </div>

      {(libraryError || error) && <div className="document-error">{libraryError || error}</div>}

      {showAdd && (
        <div className="document-add">
          <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="显示名称（可留空）" />
          <input value={path} onChange={(event) => setPath(event.target.value)} placeholder="PDF 完整路径，如 <DRIVE>\books\example.pdf" />
          <button className="btn primary sm" onClick={() => void register()} disabled={busy}>注册并关联当前笔记</button>
          <span>只保存文件路径，不上传、不拆散正文。</span>
        </div>
      )}

      {!current ? (
        <div className="document-empty">
          <h2>直接打开电子书</h2>
          <p>添加本机 PDF 后，在原书页面上选择段落建卡。笔记只记录文档、页码和选区引用。</p>
          <button className="btn primary" onClick={() => setShowAdd(true)}>添加本机 PDF</button>
          {attached.length === 0 && documents.length > 0 && (
            <div className="document-available">
              <span>或把已有电子书关联到当前笔记：</span>
              {documents.map((doc) => (
                <button key={doc.id} onClick={() => attachDocument(doc.id)}>{doc.title}</button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="document-workspace">
          {outlineOpen && (
            <aside className="document-outline" aria-label="电子书目录">
              <div className="document-outline-head">书籍目录</div>
              <div className="document-outline-list">
                {outline?.length ? (
                  <DocumentOutline items={outline} onOpen={(item) => void openOutline(item)} />
                ) : (
                  <p>{loading ? '正在读取目录…' : '这本 PDF 没有可用的章节目录，仍可使用页码和卡片书签定位。'}</p>
                )}
              </div>
            </aside>
          )}
          <div className="document-main">
            <div className="document-toolbar">
              <button className="btn xs" disabled={pageNumber <= 1} onClick={() => showDocument({ documentId: current.id, page: pageNumber - 1 })}>上一页</button>
              <label>
                第
                <input
                  type="number"
                  min={1}
                  max={pdf?.numPages ?? 1}
                  value={pageNumber}
                  onChange={(event) => showDocument({ documentId: current.id, page: Number(event.target.value) || 1 })}
                />
                / {pdf?.numPages ?? '…'} 页
              </label>
              <button className="btn xs" disabled={!!pdf && pageNumber >= pdf.numPages} onClick={() => showDocument({ documentId: current.id, page: pageNumber + 1 })}>下一页</button>
              <button className="btn xs" onClick={() => setZoom((value) => Math.max(0.6, value - 0.15))}>－</button>
              <button className="btn xs" onClick={() => setZoom((value) => Math.min(2.5, value + 0.15))}>＋</button>
              <button className="btn xs primary" onClick={() => makeCard(true)}>选区建卡</button>
              <button className="btn xs" onClick={() => makeCard(false)}>本页建卡</button>
            </div>
            <div className="document-help">在原书文字上拖选一段，再点「选区建卡」；卡片会记住当前页和选区。</div>
            <div className="pdf-viewport" ref={viewportRef}>
              {loading && <div className="pdf-loading">正在打开原电子书…</div>}
              <div className="pdf-page-shell">
                <canvas ref={canvasRef} />
                <div className="pdf-text-layer" ref={textLayerRef} />
              </div>
            </div>
            <div className="document-path" title={current.path}>{current.path}</div>
          </div>
        </div>
      )}
    </section>
  )
}
