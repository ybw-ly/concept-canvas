import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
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
  storyNoteKey,
  uid,
  type Board,
  type StoryNote,
} from '../types'
import { buildStoryFlow, storyFlowKey } from '../utils/storyFlow'
import { computeNetworkLayout } from '../utils/networkLayout'
import { fitCardSize, prepareImage } from '../utils/image'
import { StoryEdge } from './StoryEdge'
import {
  StoryAddNode,
  StoryBoardNode,
  StoryBranchNode,
  StoryNoteNode,
  StoryUiContext,
} from './StoryNodes'

const nodeTypes = {
  storyBoard: StoryBoardNode,
  storyBranch: StoryBranchNode,
  storyAdd: StoryAddNode,
  storyNote: StoryNoteNode,
}
const edgeTypes = { story: StoryEdge }

export function StoryBoard({ root }: { root: Board }) {
  const project = useStore((s) => s.project)
  const setStoryPositions = useStore((s) => s.setStoryPositions)
  const clearStoryPositions = useStore((s) => s.clearStoryPositions)
  const setStoryLayoutMode = useStore((s) => s.setStoryLayoutMode)
  const addStoryNote = useStore((s) => s.addStoryNote)
  const updateStoryNote = useStore((s) => s.updateStoryNote)
  const deleteStoryNotes = useStore((s) => s.deleteStoryNotes)
  const addStoryLink = useStore((s) => s.addStoryLink)
  const deleteStoryLinks = useStore((s) => s.deleteStoryLinks)
  const openStoryEdgeEditor = useStore((s) => s.openStoryEdgeEditor)
  const showToast = useStore((s) => s.showToast)

  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([])
  const [selNodes, setSelNodes] = useState<string[]>([])
  const [selEdges, setSelEdges] = useState<string[]>([])

  const wrapRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const flowRef = useRef<ReturnType<typeof buildStoryFlow> | null>(null)
  const networkedFor = useRef<string | null>(null)
  const connectFrom = useRef<string | null>(null)
  const pendingSelect = useRef<string | null>(null)
  const lastPaneClick = useRef<{ t: number; x: number; y: number } | null>(null)
  const fitOnce = useRef(false)

  const { screenToFlowPosition, fitView } = useReactFlow()

  const toggleCollapse = useCallback((id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const ui = useMemo(
    () => ({ collapsed, toggleCollapse }),
    [collapsed, toggleCollapse],
  )

  const flow = useMemo(
    () => buildStoryFlow(project, root, collapsed),
    [project, root, collapsed],
  )
  flowRef.current = flow
  const flowKey = useMemo(() => storyFlowKey(flow), [flow])

  // 每个项目第一次打开、还没有手动位置时，默认铺成网状
  useEffect(() => {
    if (networkedFor.current === project.id) return
    networkedFor.current = project.id
    const story = project.story
    if (!story || story.layoutMode === 'tree') return
    if (Object.keys(story.positions).length) return
    const f = flowRef.current
    if (!f) return
    setStoryPositions(computeNetworkLayout(f, 'circle'))
    window.setTimeout(() => fitView({ padding: 0.14, duration: 320 }), 180)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id])

  useEffect(() => {
    const f = flowRef.current
    if (!f) return

    const nextNodes: Node[] = f.nodes.map((spec) => ({
      id: spec.id,
      type: spec.type,
      position: { x: spec.x, y: spec.y },
      style: { width: spec.w, height: spec.h },
      data: { refId: spec.refId, processId: spec.processId },
      draggable: spec.draggable,
      selectable: spec.selectable,
      deletable: false,
      className:
        spec.type === 'storyNote'
          ? 'story-flow-node story-note-node'
          : 'story-flow-node',
    }))

    const nextEdges: Edge[] = f.edges.map((spec) => ({
      id: spec.id,
      source: spec.source,
      target: spec.target,
      type: 'story',
      data: {
        kind: spec.kind,
        label: spec.label,
        color: spec.color,
        dashed: spec.dashed,
      },
      selectable: spec.selectable,
      deletable: false,
      focusable: spec.selectable,
      markerEnd: spec.marker
        ? {
            type: MarkerType.ArrowClosed,
            width: 15,
            height: 15,
            color:
              spec.kind === 'free'
                ? spec.color ?? '#6ea8fe'
                : spec.kind === 'branch'
                  ? '#4fb3a3'
                  : '#6ea8fe',
          }
        : undefined,
    }))

    setNodes((prev) => {
      const selected = new Set(prev.filter((n) => n.selected).map((n) => n.id))
      const focus = pendingSelect.current
      pendingSelect.current = null
      return nextNodes.map((n) => ({
        ...n,
        selected: focus ? n.id === focus : selected.has(n.id),
      }))
    })
    setEdges((prev) => {
      const selected = new Set(prev.filter((e) => e.selected).map((e) => e.id))
      return nextEdges.map((e) => ({ ...e, selected: selected.has(e.id) }))
    })

    if (!fitOnce.current) {
      fitOnce.current = true
      window.setTimeout(() => fitView({ padding: 0.14, duration: 300 }), 90)
    }
    // 只在结构变化时重建；卡片文字变化不会走到这里
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flowKey])

  const onNodeDrag = useCallback(
    (_: MouseEvent | TouchEvent, node: Node) => {
      const spec = flowRef.current?.nodes.find((s) => s.id === node.id)
      if (!spec?.groupKeys?.length) return
      const dx = node.position.x - spec.x
      const dy = node.position.y - spec.y
      const keys = new Set(spec.groupKeys)
      setNodes((prev) =>
        prev.map((n) => {
          if (n.id === node.id || !keys.has(n.id)) return n
          const g = flowRef.current?.nodes.find((s) => s.id === n.id)
          return g ? { ...n, position: { x: g.x + dx, y: g.y + dy } } : n
        }),
      )
    },
    [setNodes],
  )

  const onNodeDragStop = useCallback(
    (_: MouseEvent | TouchEvent, node: Node) => {
      const spec = flowRef.current?.nodes.find((s) => s.id === node.id)
      if (!spec) return
      const pos = {
        x: Math.round(node.position.x),
        y: Math.round(node.position.y),
      }

      if (spec.type === 'storyNote') {
        updateStoryNote(spec.refId, pos)
        return
      }

      if (spec.groupKeys?.length) {
        const dx = pos.x - spec.x
        const dy = pos.y - spec.y
        const updates: Record<string, { x: number; y: number }> = {
          [spec.id]: pos,
        }
        for (const key of spec.groupKeys) {
          const g = flowRef.current?.nodes.find((s) => s.id === key)
          if (g) {
            updates[key] = {
              x: Math.round(g.x + dx),
              y: Math.round(g.y + dy),
            }
          }
        }
        setStoryPositions(updates)
      } else {
        setStoryPositions({ [spec.id]: pos })
      }
    },
    [setStoryPositions, updateStoryNote],
  )

  const onConnectStart = useCallback(
    (_: MouseEvent | TouchEvent, params: { nodeId: string | null }) => {
      connectFrom.current = params.nodeId
    },
    [],
  )

  const onConnectEnd = useCallback(
    (event: MouseEvent | TouchEvent) => {
      const from = connectFrom.current
      connectFrom.current = null
      if (!from) return

      let clientX = 0
      let clientY = 0
      if ('changedTouches' in event && event.changedTouches.length) {
        clientX = event.changedTouches[0].clientX
        clientY = event.changedTouches[0].clientY
      } else {
        const e = event as MouseEvent
        clientX = e.clientX
        clientY = e.clientY
      }

      const el = document.elementFromPoint(clientX, clientY) as HTMLElement | null
      const nodeEl = el?.closest('.react-flow__node') as HTMLElement | null
      const to = nodeEl?.getAttribute('data-id')
      if (!to || to === from) return

      const connectable = (key: string) =>
        key.startsWith('b:') || key.startsWith('n:')
      if (!connectable(from) || !connectable(to)) return

      const id = addStoryLink(from, to)
      if (!id) {
        showToast('这两张卡已经连过线了')
        return
      }
      openStoryEdgeEditor(`s:${id}`)
    },
    [addStoryLink, openStoryEdgeEditor, showToast],
  )

  const onSelectionChange = useCallback(
    ({ nodes: ns, edges: es }: OnSelectionChangeParams) => {
      setSelNodes(ns.map((n) => n.id))
      setSelEdges(es.map((e) => e.id))
    },
    [],
  )

  const createTextAt = useCallback(
    (clientX?: number, clientY?: number) => {
      const rect = wrapRef.current?.getBoundingClientRect()
      const base =
        clientX != null && clientY != null
          ? screenToFlowPosition({ x: clientX, y: clientY })
          : rect
            ? screenToFlowPosition({
                x: rect.left + rect.width / 2,
                y: rect.top + rect.height / 2,
              })
            : { x: 0, y: 0 }
      const w = 260
      const h = 150
      const id = uid('snote')
      const note: StoryNote = {
        id,
        kind: 'text',
        x: Math.round(base.x - w / 2),
        y: Math.round(base.y - h / 2),
        w,
        h,
        text: '',
        color: 'paper',
        createdAt: Date.now(),
      }
      pendingSelect.current = storyNoteKey(id)
      addStoryNote(note)
      window.setTimeout(() => {
        const el = document.querySelector(
          `.react-flow__node[data-id="${storyNoteKey(id)}"] textarea`,
        ) as HTMLTextAreaElement | null
        el?.focus()
      }, 160)
    },
    [addStoryNote, screenToFlowPosition],
  )

  const insertImage = useCallback(
    async (file: File, clientX?: number, clientY?: number) => {
      try {
        const prepared = await prepareImage(file)
        const size = fitCardSize(prepared.width, prepared.height)
        const rect = wrapRef.current?.getBoundingClientRect()
        const base =
          clientX != null && clientY != null
            ? screenToFlowPosition({ x: clientX, y: clientY })
            : rect
              ? screenToFlowPosition({
                  x: rect.left + rect.width / 2,
                  y: rect.top + rect.height / 2,
                })
              : { x: 0, y: 0 }
        const id = uid('snote')
        const assetId = uid('asset')
        pendingSelect.current = storyNoteKey(id)
        addStoryNote(
          {
            id,
            kind: 'image',
            x: Math.round(base.x - size.w / 2),
            y: Math.round(base.y - size.h / 2),
            w: size.w,
            h: size.h,
            assetId,
            createdAt: Date.now(),
          },
          { id: assetId, dataUrl: prepared.dataUrl },
        )
        showToast('图片已插入故事板')
      } catch {
        showToast('图片读取失败', 'error')
      }
    },
    [addStoryNote, screenToFlowPosition, showToast],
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t?.closest('input, textarea, [contenteditable="true"]')) return
      if (e.key !== 'Delete' && e.key !== 'Backspace') return
      if (!selNodes.length && !selEdges.length) return
      e.preventDefault()
      const noteIds = selNodes
        .filter((id) => id.startsWith('n:'))
        .map((id) => id.slice(2))
      const linkIds = selEdges
        .filter((id) => id.startsWith('s:'))
        .map((id) => id.slice(2))
      if (noteIds.length) {
        deleteStoryNotes(noteIds)
        setSelNodes([])
      }
      if (linkIds.length) {
        deleteStoryLinks(linkIds)
        setSelEdges([])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selNodes, selEdges, deleteStoryNotes, deleteStoryLinks])

  const handlePaneClick = (e: React.MouseEvent) => {
    const now = Date.now()
    const last = lastPaneClick.current
    if (
      last &&
      now - last.t < 380 &&
      Math.hypot(e.clientX - last.x, e.clientY - last.y) < 10
    ) {
      lastPaneClick.current = null
      createTextAt(e.clientX, e.clientY)
    } else {
      lastPaneClick.current = { t: now, x: e.clientX, y: e.clientY }
    }
  }

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault()
    const file = e.dataTransfer.files?.[0]
    if (file && file.type.startsWith('image/')) {
      void insertImage(file, e.clientX, e.clientY)
    }
  }

  const selectedNotes = useMemo(() => {
    const out: StoryNote[] = []
    for (const id of selNodes) {
      if (!id.startsWith('n:')) continue
      const note = project.story?.notes.find((n) => n.id === id.slice(2))
      if (note) out.push(note)
    }
    return out
  }, [selNodes, project.story?.notes])

  const selectedLinkIds = selEdges
    .filter((id) => id.startsWith('s:'))
    .map((id) => id.slice(2))

  const applyNetwork = () => {
    const f = flowRef.current
    if (!f) return
    setStoryPositions(computeNetworkLayout(f, 'circle'))
    setStoryLayoutMode('network')
    window.setTimeout(() => fitView({ padding: 0.14, duration: 350 }), 180)
  }

  const applyTree = () => {
    clearStoryPositions()
    setStoryLayoutMode('tree')
    window.setTimeout(() => fitView({ padding: 0.14, duration: 350 }), 140)
  }

  return (
    <div
      className="story-board-wrap"
      ref={wrapRef}
      onDrop={onDrop}
      onDragOver={(e) => e.preventDefault()}
    >
      <StoryUiContext.Provider value={ui}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onNodeDrag={onNodeDrag}
          onNodeDragStop={onNodeDragStop}
          onConnectStart={onConnectStart}
          onConnectEnd={onConnectEnd}
          onPaneClick={handlePaneClick}
          onSelectionChange={onSelectionChange}
          onEdgeDoubleClick={(_, edge) => {
            openStoryEdgeEditor(edge.id)
          }}
          connectionMode={ConnectionMode.Loose}
          deleteKeyCode={null}
          multiSelectionKeyCode={null}
          selectionKeyCode={null}
          zoomOnDoubleClick={false}
          minZoom={0.15}
          maxZoom={2.2}
          proOptions={{ hideAttribution: true }}
        >
          <Background
            variant={BackgroundVariant.Dots}
            gap={26}
            size={1.2}
            color="#232b39"
          />
          <Controls showInteractive={false} />
          <MiniMap
            pannable
            zoomable
            style={{ width: 150, height: 104 }}
            maskColor="rgba(8,10,14,.7)"
            nodeColor={(n) => {
              if (n.type === 'storyNote') return '#f6f1e4'
              if (n.type === 'storyBranch') return '#4fb3a3'
              if (n.type === 'storyAdd') return '#2a3240'
              const refId = (n.data as { refId?: string } | undefined)?.refId
              const b = refId
                ? project.boards.find((x) => x.id === refId)
                : undefined
              return b?.kind === 'process' ? '#e0a458' : '#6ea8fe'
            }}
          />
        </ReactFlow>
      </StoryUiContext.Provider>

      <div className="story-tools">
        <button className="tool-btn" onClick={() => createTextAt()}>
          <span className="tool-ico">T</span>
          文字
        </button>
        <button className="tool-btn" onClick={() => fileRef.current?.click()}>
          <span className="tool-ico">▣</span>
          图片
        </button>
        <span className="tool-sep" />
        <button
          className="tool-btn"
          onClick={applyNetwork}
          title="重新铺成网状；会覆盖手动位置"
        >
          网状
        </button>
        <button
          className="tool-btn"
          onClick={applyTree}
          title="回到自动树布局；会清掉手动位置"
        >
          树状
        </button>
        <button
          className="tool-btn icon"
          onClick={() => fitView({ padding: 0.14, duration: 350 })}
          title="全览"
        >
          ⤢
        </button>
      </div>

      <div className="story-board-hint">
        双击空白加卡片 · 卡片边缘拉线 · 双击连线挂注解
      </div>

      {(selectedNotes.length > 0 || selectedLinkIds.length > 0) && (
        <div className="float-bar story-float">
          {selectedNotes.length > 0 && (
            <>
              <span className="float-count">{selectedNotes.length} 张卡片</span>
              <span className="float-sep" />
              <div className="swatches">
                {CARD_TONES.map((t) => (
                  <button
                    key={t.id}
                    className="swatch"
                    style={{ background: t.bg }}
                    title={t.label}
                    onClick={() =>
                      selectedNotes.forEach((n) =>
                        updateStoryNote(n.id, { color: t.id }),
                      )
                    }
                  />
                ))}
              </div>
              <span className="float-sep" />
              <button
                className="float-btn danger"
                onClick={() => {
                  deleteStoryNotes(selectedNotes.map((n) => n.id))
                  setSelNodes([])
                }}
              >
                删除
              </button>
            </>
          )}
          {selectedLinkIds.length > 0 && (
            <>
              {selectedNotes.length > 0 && <span className="float-sep" />}
              <button
                className="float-btn"
                onClick={() => openStoryEdgeEditor(`s:${selectedLinkIds[0]}`)}
              >
                编辑连线
              </button>
              <button
                className="float-btn danger"
                onClick={() => {
                  deleteStoryLinks(selectedLinkIds)
                  setSelEdges([])
                }}
              >
                删除连线
              </button>
            </>
          )}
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
  )
}
