import { useStore } from '../store'
import { findBoard } from '../types'
import { StoryBoard } from './StoryBoard'

export function StoryView() {
  const project = useStore((s) => s.project)
  const root = findBoard(project, project.rootId)

  if (!root) {
    return (
      <div className="story-empty">
        <h2>还没有时间线</h2>
        <p>在左侧新建一张画布，它会被挂到大进程的主线下面。</p>
      </div>
    )
  }

  return (
    <div className="story-view">
      <div className="story-head">
        <div>
          <h1>{project.name}</h1>
          <p>
            每个节点是一张画布；时间、过程或情报分类都可以铺成一张网。
            可以拖动、加卡片、拉线；双击连线挂卡片注解，双击卡片进入画布，过程卡片左上角的箭头收起子分支。
          </p>
        </div>
        <div className="story-legend">
          <span>
            <i className="dot period" /> 时间段
          </span>
          <span>
            <i className="dot process" /> 过程
          </span>
          <span>
            <i className="dot branch" /> 分支
          </span>
          <span>
            <i className="dot note" /> 卡片
          </span>
        </div>
      </div>

      <StoryBoard root={root} />
    </div>
  )
}
