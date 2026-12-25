import { createContext, memo, useContext } from 'react'
import {
  Handle,
  NodeResizer,
  Position,
  type NodeProps,
} from '@xyflow/react'
import { useStore } from '../store'
import {
  CARD_TONES,
  TONE_MAP,
  findBoard,
  periodText,
  previousPeriod,
} from '../types'

export interface StoryUi {
  collapsed: Set<string>
  toggleCollapse: (id: string) => void
}

export const StoryUiContext = createContext<StoryUi>({
  collapsed: new Set(),
  toggleCollapse: () => {},
})

interface RefData {
  refId: string
  processId?: string
}

function dataOf(data: unknown): RefData {
  return data as RefData
}

function StoryHandles() {
  return (
    <>
      <Handle id="top" type="source" position={Position.Top} className="story-handle" />
      <Handle id="right" type="source" position={Position.Right} className="story-handle" />
      <Handle id="bottom" type="source" position={Position.Bottom} className="story-handle" />
      <Handle id="left" type="source" position={Position.Left} className="story-handle" />
    </>
  )
}

/** React Flow 需要节点上有 handle 才会渲染边；分支标签不给用户拉线，只留两个隐形锚点 */
function GhostHandles() {
  return (
    <>
      <Handle
        type="target"
        position={Position.Top}
        id="ghost-t"
        isConnectable={false}
        className="ghost-handle"
      />
      <Handle
        type="source"
        position={Position.Top}
        id="ghost-s"
        isConnectable={false}
        className="ghost-handle"
      />
    </>
  )
}

function StoryBoardNodeImpl({ data, selected }: NodeProps) {
  const project = useStore((s) => s.project)
  const setActiveBoard = useStore((s) => s.setActiveBoard)
  const setView = useStore((s) => s.setView)
  const openPeriodDialog = useStore((s) => s.openPeriodDialog)
  const addBranch = useStore((s) => s.addBranch)
  const cloneBoardAsNext = useStore((s) => s.cloneBoardAsNext)
  const openDiff = useStore((s) => s.openDiff)
  const { collapsed, toggleCollapse } = useContext(StoryUiContext)

  const board = findBoard(project, dataOf(data).refId)
  if (!board) return null
  const isProcess = board.kind === 'process'
  const isCollapsed = collapsed.has(board.id)
  const prev = isProcess ? undefined : previousPeriod(project, board.id)
  const entities = board.cards.filter((c) => c.entityId).length
  const branchCount = board.branches?.length ?? 0
  const stepCount = project.boards.filter((b) => b.parentId === board.id).length

  const openCanvas = () => {
    setActiveBoard(board.id)
    setView('canvas')
  }

  return (
    <div className="story-node-shell">
      <div
        className={`tree-node ${isProcess ? 'process' : 'period'}${
          selected ? ' active' : ''
        }`}
        onDoubleClick={openCanvas}
        title={board.summary || board.name}
      >
        <div className="tn-head">
          {isProcess ? (
            <>
              <button
                className="tn-toggle nodrag nopan"
                onClick={(e) => {
                  e.stopPropagation()
                  toggleCollapse(board.id)
                }}
                onDoubleClick={(e) => e.stopPropagation()}
                title={isCollapsed ? '展开' : '收起'}
              >
                {isCollapsed ? '▸' : '▾'}
              </button>
              <span className="tn-kind proc">过程</span>
              {periodText(board) && (
                <span className="tn-time">{periodText(board)}</span>
              )}
            </>
          ) : (
            <>
              <span className="tn-kind period">一段</span>
              <span className="tn-time">{periodText(board) || '未标注时间'}</span>
            </>
          )}
        </div>

        <div className="tn-name">{board.name}</div>

        <div className="tn-meta">
          {isProcess
            ? `${branchCount} 分支 · ${stepCount} 段${isCollapsed ? ' · 已收起' : ''}`
            : `${entities} 实体 · ${board.links.length} 关系`}
        </div>

        <div
          className="tn-actions"
          onDoubleClick={(e) => e.stopPropagation()}
        >
          {isProcess ? (
            <>
              <button
                className="nodrag nopan"
                onClick={(e) => {
                  e.stopPropagation()
                  openCanvas()
                }}
              >
                总览
              </button>
              <button
                className="nodrag nopan"
                onClick={(e) => {
                  e.stopPropagation()
                  openPeriodDialog(board.id)
                }}
              >
                编辑
              </button>
              <button
                className="nodrag nopan"
                onClick={(e) => {
                  e.stopPropagation()
                  addBranch(board.id)
                }}
                title="新建一条平行分支"
              >
                + 分支
              </button>
            </>
          ) : (
            <>
              <button
                className="nodrag nopan"
                onClick={(e) => {
                  e.stopPropagation()
                  openCanvas()
                }}
              >
                打开
              </button>
              <button
                className="nodrag nopan"
                onClick={(e) => {
                  e.stopPropagation()
                  cloneBoardAsNext(board.id)
                }}
                title="复制成同分支的下一段"
              >
                克隆
              </button>
              <button
                className="nodrag nopan"
                disabled={!prev}
                onClick={(e) => {
                  e.stopPropagation()
                  if (prev) openDiff(prev.id, board.id)
                }}
                title={prev ? `与「${prev.name}」对比` : '前面还没有时间段'}
              >
                对比
              </button>
            </>
          )}
        </div>
      </div>

      <StoryHandles />
    </div>
  )
}

function StoryBranchNodeImpl({ data }: NodeProps) {
  const project = useStore((s) => s.project)
  const d = dataOf(data)
  const process = findBoard(project, d.processId)
  const branch = process?.branches?.find((b) => b.id === d.refId)
  if (!branch) return null

  return (
    <div className="story-node-shell">
      <div className="tree-branch-label" title={branch.name}>
        <span className="tbl-dot" />
        <span className="tbl-name">{branch.name}</span>
      </div>
      <GhostHandles />
    </div>
  )
}

function StoryAddNodeImpl({ data }: NodeProps) {
  const addPeriod = useStore((s) => s.addPeriod)
  const addProcess = useStore((s) => s.addProcess)
  const d = dataOf(data)
  if (!d.processId) return null

  return (
    <div className="story-node-shell">
      <div className="tree-add">
        <button
          className="nodrag nopan"
          onClick={(e) => {
            e.stopPropagation()
            addPeriod(d.processId!, d.refId)
          }}
          title="在这一支新建一段时间"
        >
          ＋段
        </button>
        <button
          className="nodrag nopan"
          onClick={(e) => {
            e.stopPropagation()
            addProcess(d.processId!, d.refId)
          }}
          title="在这一支新建一个子过程"
        >
          ＋程
        </button>
      </div>
    </div>
  )
}

function StoryNoteNodeImpl({ data, selected }: NodeProps) {
  const project = useStore((s) => s.project)
  const updateStoryNote = useStore((s) => s.updateStoryNote)
  const d = dataOf(data)
  const note = project.story?.notes.find((n) => n.id === d.refId)
  if (!note) return null

  const tone = TONE_MAP[note.color ?? 'paper'] ?? CARD_TONES[0]
  const src = note.assetId ? project.assets[note.assetId] : undefined
  const isImage = note.kind === 'image'

  return (
    <div className="story-node-shell">
      <div
        className={`story-note-card${selected ? ' selected' : ''}${
          isImage ? ' image' : ''
        }`}
        style={{ backgroundColor: tone.bg, color: tone.ink }}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        {isImage ? (
          src ? (
            <img src={src} alt="" draggable={false} />
          ) : (
            <span className="story-note-missing">图片丢失</span>
          )
        ) : (
          <>
            <div className="story-note-grip">
              <span />
              <span />
              <span />
            </div>
            <textarea
              className="nodrag nowheel"
              value={note.text ?? ''}
              placeholder="写点什么…"
              onChange={(e) => updateStoryNote(note.id, { text: e.target.value })}
            />
          </>
        )}
      </div>

      {selected && (
        <NodeResizer
          minWidth={140}
          minHeight={70}
          lineClassName="story-resize-line"
          handleClassName="story-resize-handle"
          onResizeEnd={(_, p) =>
            updateStoryNote(note.id, {
              x: Math.round(p.x),
              y: Math.round(p.y),
              w: Math.round(p.width),
              h: Math.round(p.height),
            })
          }
        />
      )}

      <StoryHandles />
    </div>
  )
}

export const StoryBoardNode = memo(StoryBoardNodeImpl)
export const StoryBranchNode = memo(StoryBranchNodeImpl)
export const StoryAddNode = memo(StoryAddNodeImpl)
export const StoryNoteNode = memo(StoryNoteNodeImpl)
