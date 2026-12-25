import { useCallback, useEffect, useState } from 'react'
import {
  formatLibraryTime,
  snapshotHtmlUrl,
  snapshotScan,
  type LibraryItem,
  type SnapshotScanResult,
} from '../library'

function groupMessageFor(item: LibraryItem, mode: 'players' | 'full') {
  const base = mode === 'full' ? '完整版' : '玩家版（已滤掉 spoil 内容）'
  return `【只读快照】${item.name}（${base}）——用浏览器打开直接看，仅群内传阅，别转发出去；发现要改的在群里说，别改文件。`
}

export function SnapshotDialog({
  item,
  onClose,
}: {
  item: LibraryItem
  onClose: () => void
}) {
  const [mode, setMode] = useState<'players' | 'full'>('players')
  const [scan, setScan] = useState<SnapshotScanResult | null>(null)
  const [keptIds, setKeptIds] = useState<Set<string>>(new Set())
  const [error, setError] = useState('')
  const [copied, setCopied] = useState('')

  const doScan = useCallback(async (m: 'players' | 'full') => {
    setScan(null)
    setError('')
    try {
      const r = await snapshotScan(item.file, m)
      setScan(r)
      setKeptIds(new Set(r.boards.filter((b) => b.kept).map((b) => b.id)))
    } catch (e) {
      setError(`机审失败：${(e as Error).message}`)
    }
  }, [item.file])

  useEffect(() => {
    void doScan(mode)
  }, [mode, doScan])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const toggleBoard = (id: string) => {
    setKeptIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const url = mode === 'players' ? snapshotHtmlUrl(item.file, mode, Array.from(keptIds)) : snapshotHtmlUrl(item.file, mode, [])
  const hasKeep = mode === 'full' || keptIds.size > 0
  const privacyBad = (scan?.privacy.hits.length ?? 0) > 0
  const blocked = scan?.blocked ?? false
  const canDownload = hasKeep && !blocked && !privacyBad

  const copyToClipboard = (text: string, what: string) => {
    navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopied(what)
        setTimeout(() => setCopied(''), 1800)
      })
      .catch(() => setError('复制失败：浏览器不给剪贴板权限'))
  }

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal snap-modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>导出 HTML 快照（只读）</h2>
          <button className="icon-btn" onClick={onClose} title="关闭">×</button>
        </div>

        <div className="modal-body snap-body">
          <div className="snap-note-line">
            <b>{item.name}</b>
            <span className="dim">
              {item.file} · 笔记库里已保存的版本（{formatLibraryTime(item.updatedAt)}）；若有未保存修改，请先保存进笔记库。
            </span>
          </div>

          <div className="snap-modes">
            <label className="snap-mode">
              <input type="radio" name="snap-mode" checked={mode === 'players'} onChange={() => setMode('players')} />
              <div>
                <b>玩家版</b>
                <span className="dim">按约定剔板 + 剔剧透卡 + 勾选画布（可改）</span>
              </div>
            </label>
            <label className="snap-mode">
              <input type="radio" name="snap-mode" checked={mode === 'full'} onChange={() => setMode('full')} />
              <div>
                <b>整份</b>
                <span className="dim">全部画布与卡；含 KP 视角，剧透不可回收</span>
              </div>
            </label>
          </div>

          {mode === 'full' && (
            <div className="snap-banner warn">整份=原样外发；确认群里没有要玩/在玩的玩家，再下载。</div>
          )}

          {scan?.blocked && <div className="snap-banner danger">{scan.blockReason}</div>}

          {scan && !scan.blocked && mode === 'players' && (
            <>
              <div className="snap-sub">画布勾选（根画布始终包含）</div>
              <div className="snap-board-list">
                {scan.boards.map((b) => (
                  <label key={b.id} className={`snap-board${b.isRoot ? ' locked' : ''}`}>
                    <input
                      type="checkbox"
                      checked={b.isRoot || keptIds.has(b.id)}
                      disabled={b.isRoot}
                      onChange={() => toggleBoard(b.id)}
                    />
                    <span>{b.name || '(未命名画布)'}</span>
                    <span className="dim">{b.cards} 卡</span>
                  </label>
                ))}
              </div>
            </>
          )}

          {scan && !scan.blocked && (
            <>
              <div className="snap-sub">机审小结</div>
              <div className="snap-scan">
                <div className={privacyBad ? 'chip bad' : 'chip ok'}>
                  {privacyBad ? `隐私异常 ${scan.privacy.hits.length}` : '隐私清洁'}
                </div>
                {mode === 'players' ? (
                  <>
                    <div className="chip neutral">剔板 {scan.droppedBoards.length}</div>
                    <div className="chip neutral">剔剧透卡 {scan.droppedCards.length}</div>
                    {scan.signals.length ? (
                      <div className="chip warn">残留真相嫌疑 {scan.signals.length}（需人工裁决）</div>
                    ) : (
                      <div className="chip ok">无残留关键词嫌疑</div>
                    )}
                  </>
                ) : (
                  <div className="chip warn">整份，剧透标记卡 {scan.spoilerFlags.length} 张</div>
                )}
                {scan.privacy.images > 0 && <div className="chip neutral">内嵌图 {scan.privacy.images} 张 → 不导出</div>}
                {scan.privacy.storyNotes > 0 && <div className="chip neutral">故事线便签 {scan.privacy.storyNotes} 条 → 不导出</div>}
              </div>

              {scan.signals.length > 0 && mode === 'players' && (
                <div className="snap-signals">
                  {scan.signals.slice(0, 8).map((s, i) => (
                    <div key={i} className="snap-signal">
                      【{s.board}】{s.title} ← {s.words}
                    </div>
                  ))}
                  {scan.signals.length > 8 && <div className="dim">…共 {scan.signals.length} 条，丢群前要逐条裁决（完整清单在审计里）</div>}
                </div>
              )}

              {scan.privacy.hits.length > 0 && (
                <div className="snap-signals bad">
                  {scan.privacy.hits.slice(0, 6).map((h, i) => (
                    <div key={i}>
                      {h.rule} @ {h.board} › {h.card} › {h.frag}
                    </div>
                  ))}
                  {scan.privacy.hits.length > 6 && <div className="dim">…共 {scan.privacy.hits.length} 处，先在笔记里删干净再导。</div>}
                </div>
              )}

              <details className="snap-audit">
                <summary>
                  审计报告全文{' '}
                  <button
                    className="btn xs"
                    onClick={(e) => {
                      e.preventDefault()
                      copyToClipboard(scan.auditText, 'audit')
                    }}
                  >
                    {copied === 'audit' ? '已复制' : '复制审计'}
                  </button>
                </summary>
                <pre className="snap-audit-pre">{scan.auditText}</pre>
              </details>
            </>
          )}

          {error && <div className="library-error">{error}</div>}

          <div className="snap-howto">
            下载后把 .html 文件直接发进跑团群（群文件即可），群友用浏览器打开就是只读页——无脚本、无外链、不上传任何东西。
          </div>
        </div>

        <div className="modal-foot snap-actions">
          <button
            className="btn sm"
            onClick={() => copyToClipboard(groupMessageFor(item, mode), 'msg')}
            title="复制一条随文件发群里的说明"
          >
            {copied === 'msg' ? '已复制' : '复制群发提示语'}
          </button>
          <span className="foot-spacer" />
          <a
            className={`btn sm primary${canDownload ? '' : ' disabled'}`}
            href={canDownload ? url : undefined}
            target="_blank"
            rel="noreferrer"
            title={
              blocked
                ? '该笔记玩家版快照已封'
                : privacyBad
                  ? '隐私机审未过，先清理'
                  : !hasKeep
                    ? '玩家版下没有勾任何画布'
                    : '生成并下载只读 HTML 快照'
            }
            onClick={(e) => !canDownload && e.preventDefault()}
          >
            下载 .html 快照
          </a>
        </div>
      </div>
    </div>
  )
}
