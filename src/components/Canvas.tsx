import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Edge,
  type Node,
  type OnSelectionChangeParams,
} from '@xyflow/react'
import { useStore } from '../store'
import {
  CARD_TONES,
  LINK_COLORS,
  edgeEndpointId,
  edgeEndpointLinkId,
  isEdgeEndpoint,
  toneOf,
  uid,
  type Card,
} from '../types'
import { anchorFromPoint } from '../utils/anchors'
import { linkLabelPoint } from '../utils/edgeLabel'
import { fitCardSize, prepareImage } from '../utils/image'
import { ImageCardNode, TextCardNode } from './cards'
import { CanvasHeader } from './CanvasHeader'
import { LinkEdge } from './LinkEdge'

/** 关系标签的隐形锚点：只在标签位置占 1×1，让连线端点可以落在“关系”上 */
function EdgeAnchorNode() {
  return null
}

const nodeTypes = { textCard: TextCardNode, imageCard: ImageCardNode, edgeAnchor: EdgeAnchorNode }
const edgeTypes = { link: LinkEdge }

type FlowNode = Node<{ kind: 'text' | 'image' }>

export function Canvas({ embedded = false }: { embedded?: boolean } = {}) {
  const board = useStore(
    (s) =>
      s.project.boards.find((b) => b.id === s.activeBoardId) ??
      s.project.boards.find((b) => b.kind === 'period') ??
      s.project.boards[0],
  )
  const addCard = useStore((s) => s.addCard)
  const updateCards = useStore((s) => s.updateCards)
  const deleteCards = useStore((s) => s.deleteCards)
  const duplicateCards = useStore((s) => s.duplicateCards)
  const setCardColor = useStore((s) => s.setCardColor)
  const addLink = useStore((s) => s.addLink)
  const deleteLinks = useStore((s) => s.deleteLinks)
  const pushHistory = useStore((s) => s.pushHistory)
  const undo = useStore((s) => s.undo)
  const redo = useStore((s) => s.redo)
  const canUndo = useStore((s) => s.past.length > 0)
  const canRedo = useStore((s) => s.future.length > 0)
  const openLinkEditor = useStore((s) => s.openLinkEditor)
  const focusCard = useStore((s) => s.focusCard)
  const focusCardId = useStore((s) => s.focusCardId)
  const focusSeq = useStore((s) => s.focusSeq)
  const showToast = useStore((s) => s.showToast)
  const linking = useStore((s) => s.linking)
  const cancelLink = useStore((s) => s.cancelLink)
  const addEntityCard = useStore((s) => s.addEntityCard)
  const openEntityDialog = useStore((s) => s.openEntityDialog)
  const openReferences = useStore((s) => s.openReferences)
  const openCardSource = useStore((s) => s.openCardSource)
  const showSource = useStore((s) => s.showSource)
  const showDocument = useStore((s) => s.showDocument)

  const [nodes, setNodes, onNodesChange] = useNodesState<FlowNode>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([])
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([])
  const [selectedEdgeIds, setSelectedEdgeIds] = useState<string[]>([])
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null)

  const wrapRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const lastPaneClick = useRef<{ t: number; x: number; y: number } | null>(null)
  const { screenToFlowPosition, fitView, setCenter, getViewport } = useReactFlow()

  const structure = useMemo(() => {
    if (!board) return ''
    return (
      board.cards
        .map(
          (c) =>
            `${c.id}|${c.kind}|${c.x}|${c.y}|${c.w}|${c.h}|${c.color ?? ''}|${c.assetId ?? ''}`,
        )
        .join(';') +
      '#' +
      board.links
        .map(
          (l) =>
            `${l.id}|${l.from}|${l.to}|${l.label}|${l.color}|${l.dashed ? 1 : 0}|` +
            `${l.fromAnchor?.side ?? ''}${l.fromAnchor?.t ?? ''}|${l.toAnchor?.side ?? ''}${l.toAnchor?.t ?? ''}`,
        )
        .join(';')
    )
  }, [board])

  useEffect(() => {
    if (!board) return
    const cardNodes: FlowNode[] = board.cards.map((c) => ({
      id: c.id,
      type: c.kind === 'text' ? 'textCard' : 'imageCard',
      position: { x: c.x, y: c.y },
      style: { width: c.w, height: c.h },
      data: { kind: c.kind },
    }))

    // 被别的连线当作端点的关系标签：在纸签位置放一个隐形锚点
    const referenced = new Set<string>()
    for (const l of board.links) {
      for (const ep of [l.from, l.to]) {
        if (!isEdgeEndpoint(ep)) continue
        const lid = edgeEndpointLinkId(ep)
        if (board.links.some((x) => x.id === lid)) referenced.add(lid)
      }
    }
    const anchorNodes: FlowNode[] = []
    for (const lid of referenced) {
      const ref = board.links.find((l) => l.id === lid)
      if (!ref) continue
      const p = linkLabelPoint(board.cards, ref)
      if (!p) continue
      anchorNodes.push({
        id: edgeEndpointId(lid),
        type: 'edgeAnchor',
        position: { x: p.x - 0.5, y: p.y - 0.5 },
        style: { width: 1, height: 1, opacity: 0, pointerEvents: 'none' },
        draggable: false,
        selectable: false,
        connectable: false,
        focusable: false,
        data: { kind: 'text' },
      })
    }
    const nextNodes: FlowNode[] = [...cardNodes, ...anchorNodes]
    const nextEdges: Edge[] = board.links.map((l) => ({
      id: l.id,
      source: l.from,
      target: l.to,
      type: 'link',
      markerEnd: {
        type: MarkerType.ArrowClosed,
        width: 17,
        height: 17,
        color: l.color,
      },
      style: { stroke: l.color, strokeWidth: 2 },
      data: {
        label: l.label,
        color: l.color,
        dashed: l.dashed,
        strength: l.strength,
        fromAnchor: l.fromAnchor,
        toAnchor: l.toAnchor,
      },
    }))

    setNodes((prev) => {
      const sel = new Set(prev.filter((n) => n.selected).map((n) => n.id))
      return nextNodes.map((n) => ({ ...n, selected: sel.has(n.id) }))
    })
    setEdges((prev) => {
      const sel = new Set(prev.filter((e) => e.selected).map((e) => e.id))
      return nextEdges.map((e) => ({ ...e, selected: sel.has(e.id) }))
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [structure])

  // 首次有卡片、或切换画布时，自动铺满视野
  const fitBoardRef = useRef('')
  useEffect(() => {
    if (!board || nodes.length === 0) return
    // 等节点真正换成当前画布的卡片后再 fit，避免导入/切画布时用旧节点数量提前标记
    const cardNodeCount = nodes.filter((n) => !isEdgeEndpoint(n.id)).length
    if (cardNodeCount !== board.cards.length) return
    if (fitBoardRef.current === board.id) return
    fitBoardRef.current = board.id
    const t = setTimeout(() => fitView({ padding: 0.2, duration: 260 }), 80)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board?.id, nodes.length, fitView])

  // 侧栏点卡片 / 新建卡片 → 选中；不在视野内时才平移过去
  useEffect(() => {
    if (!focusCardId || !board) return
    const c = board.cards.find((x) => x.id === focusCardId)
    if (!c) return
    setNodes((prev) => prev.map((n) => ({ ...n, selected: n.id === focusCardId })))
    setEdges((prev) => prev.map((e) => ({ ...e, selected: false })))

    const vp = getViewport()
    const rect = wrapRef.current?.getBoundingClientRect()
    if (rect) {
      const left = -vp.x / vp.zoom
      const top = -vp.y / vp.zoom
      const right = (rect.width - vp.x) / vp.zoom
      const bottom = (rect.height - vp.y) / vp.zoom
      const visible =
        c.x > left + 16 &&
        c.x + c.w < right - 16 &&
        c.y > top + 16 &&
        c.y + c.h < bottom - 16
      if (!visible) {
        setCenter(c.x + c.w / 2, c.y + c.h / 2, {
          zoom: Math.max(1, vp.zoom),
          duration: 420,
        })
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusSeq])

  const onSelectionChange = useCallback(({ nodes: ns, edges: es }: OnSelectionChangeParams) => {
    setSelectedNodeIds(ns.map((n) => n.id))
    setSelectedEdgeIds(es.map((e) => e.id))
    if (ns.length === 1) {
      const card = useStore.getState().project.boards
        .flatMap((item) => item.cards)
        .find((item) => item.id === ns[0].id)
      if (card?.documentRefs?.[0]) showDocument(card.documentRefs[0])
      else if (card?.sourceIds?.[0]) showSource(card.sourceIds[0])
    }
  }, [showSource, showDocument])

  const viewportCenter = () => {
    const rect = wrapRef.current?.getBoundingClientRect()
    if (!rect) return { x: 0, y: 0 }
    return screenToFlowPosition({
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    })
  }

  const findFreeSpot = (x: number, y: number, w: number, h: number) => {
    const cards = board?.cards ?? []
    const offsets: Array<[number, number]> = [[0, 0]]
    for (let ring = 1; ring <= 6; ring++) {
      for (const [sx, sy] of [
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1],
        [1, 1],
        [-1, 1],
        [1, -1],
        [-1, -1],
      ]) {
        offsets.push([sx * ring * 72, sy * ring * 72])
      }
    }
    for (const [dx, dy] of offsets) {
      const nx = x + dx
      const ny = y + dy
      const clash = cards.some(
        (c) =>
          nx < c.x + c.w + 24 &&
          nx + w + 24 > c.x &&
          ny < c.y + c.h + 24 &&
          ny + h + 24 > c.y,
      )
      if (!clash) return { x: nx, y: ny }
    }
    return { x, y }
  }

  const createTextAt = (px?: number, py?: number) => {
    const base = px != null && py != null ? screenToFlowPosition({ x: px, y: py }) : viewportCenter()
    const w = 280
    const h = 168
    let x = Math.round(base.x - w / 2)
    let y = Math.round(base.y - h / 2)
    if (px == null) {
      const spot = findFreeSpot(x, y, w, h)
      x = Math.round(spot.x)
      y = Math.round(spot.y)
    }
    const id = uid('card')
    addCard({
      id,
      kind: 'text',
      x,
      y,
      w,
      h,
      html: '',
      color: 'paper',
      createdAt: Date.now(),
    })
    window.setTimeout(() => focusCard(id), 80)
  }

  const insertImage = useCallback(
    async (file: File, clientX?: number, clientY?: number) => {
      try {
        const prepared = await prepareImage(file)
        const size = fitCardSize(prepared.width, prepared.height)
        const anchor =
          clientX != null && clientY != null
            ? screenToFlowPosition({ x: clientX, y: clientY })
            : viewportCenter()
        let x = Math.round(anchor.x - size.w / 2)
        let y = Math.round(anchor.y - size.h / 2)
        if (clientX == null) {
          const spot = findFreeSpot(x, y, size.w, size.h)
          x = Math.round(spot.x)
          y = Math.round(spot.y)
        }
        const assetId = uid('asset')
        const id = uid('card')
        const card: Card = {
          id,
          kind: 'image',
          x,
          y,
          w: size.w,
          h: size.h,
          assetId,
          createdAt: Date.now(),
        }
        addCard(card, { id: assetId, dataUrl: prepared.dataUrl })
        window.setTimeout(() => focusCard(id), 80)
        showToast('图片已插入')
      } catch {
        showToast('图片读取失败', 'error')
      }
    },
    [addCard, screenToFlowPosition, showToast],
  )

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t?.closest('input, textarea, [contenteditable="true"]')) return
      const item = [...(e.clipboardData?.items ?? [])].find((i) =>
        i.type.startsWith('image/'),
      )
      const file = item?.getAsFile()
      if (file) {
        e.preventDefault()
        void insertImage(file)
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [insertImage])

  // 快捷键：删除 / 复制 / 撤销
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t?.closest('input, textarea, [contenteditable="true"]')) return
      const mod = e.ctrlKey || e.metaKey

      if ((e.key === 'Delete' || e.key === 'Backspace') && (selectedNodeIds.length || selectedEdgeIds.length)) {
        e.preventDefault()
        if (selectedNodeIds.length) deleteCards(selectedNodeIds)
        if (selectedEdgeIds.length) deleteLinks(selectedEdgeIds)
        setSelectedNodeIds([])
        setSelectedEdgeIds([])
        return
      }
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
        return
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        redo()
        return
      }
      if (mod && e.key.toLowerCase() === 'd' && selectedNodeIds.length) {
        e.preventDefault()
        const created = duplicateCards(selectedNodeIds)
        if (created.length) {
          setSelectedNodeIds(created)
          showToast('已复制卡片')
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedNodeIds, selectedEdgeIds, deleteCards, deleteLinks, undo, redo, duplicateCards, showToast])

  // 按住卡片边框拉线：起点是按下位置，终点吸附到目标卡片最近的一条边
  useEffect(() => {
    if (!linking) {
      setCursor(null)
      return
    }
    const onMove = (e: PointerEvent) => setCursor({ x: e.clientX, y: e.clientY })
    const onUp = (e: PointerEvent) => {
      const fromId = linking.fromId
      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null
      const nodeEl = el?.closest('.react-flow__node') as HTMLElement | null
      let targetId = nodeEl?.getAttribute('data-id') ?? ''

      // 没落在卡片上时，检查是否落在某条连线的关系纸签上
      if (!targetId) {
        const tagEl = el?.closest('.link-tag') as HTMLElement | null
        const tagLinkId = tagEl?.getAttribute('data-link-id')
        if (tagLinkId) targetId = edgeEndpointId(tagLinkId)
      }

      if (targetId && targetId !== fromId) {
        const targetIsEdge = isEdgeEndpoint(targetId)
        const targetCard = targetIsEdge
          ? undefined
          : board?.cards.find((c) => c.id === targetId)
        const targetLink = targetIsEdge
          ? board?.links.find((l) => l.id === edgeEndpointLinkId(targetId))
          : undefined
        if (targetCard || targetLink) {
          const flow = screenToFlowPosition({ x: e.clientX, y: e.clientY })
          const toAnchor = targetCard
            ? anchorFromPoint(
                flow.x - targetCard.x,
                flow.y - targetCard.y,
                targetCard.w,
                targetCard.h,
              )
            : undefined
          const id = uid('link')
          addLink({
            id,
            from: fromId,
            to: targetId,
            label: '',
            color: LINK_COLORS[0],
            fromAnchor: linking.fromAnchor,
            toAnchor,
          })
          openLinkEditor(id)
        }
      }
      cancelLink()
      setCursor(null)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [linking, board, screenToFlowPosition, addLink, openLinkEditor, cancelLink])

  useEffect(() => {
    if (!linking) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        cancelLink()
        setCursor(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [linking, cancelLink])

  /** 自己判断双击：不依赖浏览器把两次 click 合成 dblclick */
  const handlePaneClick = (e: React.MouseEvent) => {
    const now = Date.now()
    const last = lastPaneClick.current
    if (last && now - last.t < 380 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 10) {
      lastPaneClick.current = null
      createTextAt(e.clientX, e.clientY)
    } else {
      lastPaneClick.current = { t: now, x: e.clientX, y: e.clientY }
    }
  }

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault()
    const entityId = e.dataTransfer.getData('application/x-weave-entity')
    if (entityId) {
      const pos = screenToFlowPosition({ x: e.clientX, y: e.clientY })
      addEntityCard(entityId, pos.x, pos.y)
      return
    }
    const file = e.dataTransfer.files?.[0]
    if (file && file.type.startsWith('image/')) {
      void insertImage(file, e.clientX, e.clientY)
    }
  }

  const onNodeDragStart = useCallback(() => {
    pushHistory()
  }, [pushHistory])

  const onNodeDragStop = useCallback(
    (_event: unknown, _node: FlowNode, dragged: FlowNode[]) => {
      const patches: Record<string, { x: number; y: number }> = {}
      for (const n of dragged) {
        patches[n.id] = { x: Math.round(n.position.x), y: Math.round(n.position.y) }
      }
      updateCards(patches)
    },
    [updateCards],
  )

  const onEdgeDoubleClick = useCallback(
    (_event: React.MouseEvent, edge: Edge) => openLinkEditor(edge.id),
    [openLinkEditor],
  )

  const miniMapNodeColor = useCallback(
    (n: Node) => {
      if (isEdgeEndpoint(n.id)) return 'transparent'
      const c = board?.cards.find((x) => x.id === n.id)
      return c ? toneOf(c).bg : '#6e7688'
    },
    [board],
  )

  if (!board) return null

  const selectedCard =
    selectedNodeIds.length === 1
      ? board.cards.find((c) => c.id === selectedNodeIds[0])
      : undefined
  const canMarkEntity =
    selectedCard?.kind === 'text' && !selectedCard.entityId

  return (
    <div className={`canvas-stage${embedded ? ' embedded' : ''}`}>
      {!embedded && <CanvasHeader board={board} />}
      <div
        className={`canvas-wrap${linking ? ' linking' : ''}`}
        ref={wrapRef}
        onDrop={onDrop}
        onDragOver={(e) => e.preventDefault()}
      >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onSelectionChange={onSelectionChange}
        onPaneClick={handlePaneClick}
        onNodeDragStart={onNodeDragStart}
        onNodeDragStop={onNodeDragStop}
        onEdgeDoubleClick={onEdgeDoubleClick}
        onlyRenderVisibleElements
        deleteKeyCode={null}
        zoomOnDoubleClick={false}
        minZoom={0.12}
        maxZoom={2.5}
        fitView
        fitViewOptions={{ padding: 0.2 }}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={24} size={1.2} color="#232b39" />
        <Controls showInteractive={false} />
        <MiniMap
          pannable
          zoomable
          style={{ width: 150, height: 104 }}
          maskColor="rgba(8,10,14,.7)"
          nodeColor={miniMapNodeColor}
        />
      </ReactFlow>

      <div className="canvas-tools">
        <button className="tool-btn" onClick={() => createTextAt()}>
          <span className="tool-ico">T</span>
          文字
        </button>
        <button className="tool-btn" onClick={() => fileRef.current?.click()}>
          <span className="tool-ico">▣</span>
          图片
        </button>
        <span className="tool-sep" />
        <button className="tool-btn icon" onClick={() => fitView({ padding: 0.2, duration: 350 })} title="适应画布">
          ⤢
        </button>
        <button className="tool-btn icon" onClick={undo} disabled={!canUndo} title="撤销 Ctrl+Z">
          ↶
        </button>
        <button className="tool-btn icon" onClick={redo} disabled={!canRedo} title="重做 Ctrl+Shift+Z">
          ↷
        </button>
      </div>

      {linking && cursor && (() => {
        const r = wrapRef.current?.getBoundingClientRect()
        if (!r) return null
        return (
          <svg className="link-preview">
            <line
              x1={linking.startX - r.left}
              y1={linking.startY - r.top}
              x2={cursor.x - r.left}
              y2={cursor.y - r.top}
            />
            <circle cx={cursor.x - r.left} cy={cursor.y - r.top} r={4.5} />
          </svg>
        )
      })()}

      {board && board.cards.length === 0 && (
        <div className="canvas-empty">
          <strong>空白画布</strong>
          <span>双击任意位置新建文字卡片</span>
          <span>也可以把图片直接拖进来</span>
        </div>
      )}

      {selectedNodeIds.length > 0 && (
        <div className="float-bar">
          <span className="float-count">{selectedNodeIds.length} 张</span>
          <span className="float-sep" />
          <div className="swatches">
            {CARD_TONES.map((t) => (
              <button
                key={t.id}
                className="swatch"
                style={{ background: t.bg }}
                title={t.label}
                onClick={() => setCardColor(selectedNodeIds, t.id)}
              />
            ))}
          </div>
          <span className="float-sep" />
          {canMarkEntity && selectedCard && (
            <button
              className="float-btn"
              onClick={() =>
                openEntityDialog({ mode: 'card', cardId: selectedCard.id })
              }
            >
              设为实体
            </button>
          )}
          {selectedCard && (
            <button
              className="float-btn"
              onClick={() => selectedCard.sourceIds?.length || selectedCard.documentRefs?.length
                ? openCardSource(selectedCard.id)
                : openReferences('sources', selectedCard.id)}
            >
              {selectedCard.sourceIds?.length || selectedCard.documentRefs?.length ? '回到原文' : '关联原文'}
            </button>
          )}
          <button
            className="float-btn"
            onClick={() => {
              const created = duplicateCards(selectedNodeIds)
              if (created.length) {
                setSelectedNodeIds(created)
                showToast('已复制卡片')
              }
            }}
          >
            复制
          </button>
          <button
            className="float-btn danger"
            onClick={() => {
              deleteCards(selectedNodeIds)
              setSelectedNodeIds([])
            }}
          >
            删除
          </button>
        </div>
      )}

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void insertImage(f)
          e.target.value = ''
        }}
      />
      </div>
    </div>
  )
}
