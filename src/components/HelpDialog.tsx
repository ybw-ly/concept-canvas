import { useEffect } from 'react'

export function HelpDialog({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>怎么用这张画布</h2>
          <button className="icon-btn" onClick={onClose}>×</button>
        </div>
        <div className="modal-body help-body">
          <p className="help-lead">
            一张画布是<b>一段时间</b>；画布之间是<b>过程</b>，过程可以展开、可以分叉；
            同一个<b>实体</b>跨画布保持身份，但每张画布里的关系链可以不同。
          </p>

          <ol className="help-steps">
            <li>
              <b>把内容铺开</b>
              <span>
                顶部切到「故事线」，画布会按时间、过程或情报分类先铺成一张网。
                点过程卡片左上角的箭头可以收起子分支；双击卡片进入那张画布。
              </span>
            </li>
            <li>
              <b>在关系网上自由加工</b>
              <span>
                故事线本身就是一张网：拖开卡片重新摆放；双击空白新建文字卡；
                工具栏「图片」插图片；从卡片边缘的小圆点拉线。
                双击任意连线可以写标签、挂一张卡片注解；工具栏「网状 / 树状」可以重新铺布局。
              </span>
            </li>
            <li>
              <b>放卡片</b>
              <span>
                双击画布空白处新建文字卡；左上角「图片」或拖文件插入图片；
                右下角拖动改大小。
              </span>
            </li>
            <li>
              <b>拉线连关系</b>
              <span>
                鼠标移到卡片边缘，按住边框任意一点拖到另一张卡。双击线可以写标签、
                改颜色、调关系强弱、改虚线。写好的关系纸签也能直接拖动，拉出新线；
                把线拉到某张纸签上，则连接到那条关系本身。
              </span>
            </li>
            <li>
              <b>让实体跨画布</b>
              <span>
                选中文字卡 → 底部「设为实体」。之后从左侧实体库拖到任何画布，
                都是同一个实体；点左侧实体可以看它跨时间的轨迹和每一段的关系链。
              </span>
            </li>
            <li>
              <b>让笔记从原文生长</b>
              <span>
                顶部「研读」直接打开本机 PDF 原书，并与画布同屏。拖选原书文字后点「选区建卡」；
                卡片只保存页码与选区引用。点卡片 § 或「回到原文」返回对应页并高亮。顶部「术语」维护固定译名。
              </span>
            </li>
            <li>
              <b>看关系怎么变</b>
              <span>
                画布头部「对比上一段」，或故事线里时间段卡片的「对比」。
                会自动列出实体出现/未出现、关系新增/消失、标签和强弱变化。
              </span>
            </li>
          </ol>

          <div className="help-keys">
            <span><kbd>Ctrl</kbd>+<kbd>K</kbd> 全局搜索</span>
            <span><kbd>Delete</kbd> 删除选中</span>
            <span><kbd>Ctrl</kbd>+<kbd>D</kbd> 复制</span>
            <span><kbd>Ctrl</kbd>+<kbd>Z</kbd> 撤销（画布内编辑）</span>
            <span><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd> 重做</span>
          </div>

          <div className="help-note">
            旧版本的画布会自动迁移：原来的每张画布变成「大进程」主线上的一段，卡片和图片都保留。
            想直接看完整示例，可以在右上角「导出」菜单里选择「载入示例：A 与 B 的五年」。
          </div>
        </div>
        <div className="modal-foot">
          <button className="btn primary" onClick={onClose}>开始</button>
        </div>
      </div>
    </div>
  )
}
