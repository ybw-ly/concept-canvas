import { useStore } from '../store'
import {
  boardPath,
  periodText,
  previousPeriod,
  type Board,
} from '../types'

export function CanvasHeader({ board }: { board: Board }) {
  const project = useStore((s) => s.project)
  const setActiveBoard = useStore((s) => s.setActiveBoard)
  const setView = useStore((s) => s.setView)
  const openPeriodDialog = useStore((s) => s.openPeriodDialog)
  const openDiff = useStore((s) => s.openDiff)
  const cloneBoardAsNext = useStore((s) => s.cloneBoardAsNext)

  const path = boardPath(project, board.id)
  const prev = previousPeriod(project, board.id)

  return (
    <div className="canvas-head">
      <div className="canvas-crumbs">
        <button className="crumb-story" onClick={() => setView('story')}>
          故事线
        </button>
        {path.map((b, i) => (
          <span key={b.id} className="crumb-wrap">
            <i>›</i>
            {i === path.length - 1 ? (
              <span className="crumb current">{b.name}</span>
            ) : (
              <button className="crumb" onClick={() => setActiveBoard(b.id)}>
                {b.name}
              </button>
            )}
          </span>
        ))}
      </div>

      <div className="canvas-title">
        <h1>{board.name}</h1>
        <button
          className="period-badge"
          onClick={() => openPeriodDialog(board.id)}
          title="编辑时间段和说明"
        >
          {periodText(board) || '标注时间段'}
        </button>
        <span className={`kind-badge ${board.kind}`}>
          {board.kind === 'process' ? '过程' : '时间段'}
        </span>
      </div>

      <div className="canvas-actions">
        {board.kind === 'period' && prev && (
          <button
            className="btn ghost xs"
            onClick={() => openDiff(prev.id, board.id)}
            title={`与「${prev.name}」对比关系链`}
          >
            对比上一段
          </button>
        )}
        {board.kind === 'period' && (
          <button className="btn ghost xs" onClick={() => cloneBoardAsNext(board.id)}>
            克隆为下一段
          </button>
        )}
        <button className="btn ghost xs" onClick={() => openPeriodDialog(board.id)}>
          编辑说明
        </button>
        <button className="btn ghost xs" onClick={() => setView('story')}>
          故事线
        </button>
      </div>
    </div>
  )
}
