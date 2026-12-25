import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { cardPlainText, ENTITY_TYPES, entityTypeMeta } from '../types'

export function EntityDialog() {
  const dialog = useStore((s) => s.entityDialog)
  const project = useStore((s) => s.project)
  const createEntity = useStore((s) => s.createEntity)
  const assignEntityToCard = useStore((s) => s.assignEntityToCard)
  const openEntityDialog = useStore((s) => s.openEntityDialog)

  const card =
    dialog?.mode === 'card'
      ? project.boards.flatMap((b) => b.cards).find((c) => c.id === dialog.cardId)
      : undefined

  const prefill = card ? cardPlainText(card).slice(0, 24) : ''
  const [name, setName] = useState(prefill)
  const [type, setType] = useState('org')

  const close = () => openEntityDialog(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!dialog) return null

  const save = () => {
    const n = name.trim() || prefill || '新实体'
    const id = createEntity(n, type)
    if (dialog.mode === 'card') assignEntityToCard(dialog.cardId, id)
    close()
  }

  return (
    <div className="modal-backdrop" onMouseDown={close}>
      <div className="modal small" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{dialog.mode === 'card' ? '把卡片标记为实体' : '新建实体'}</h2>
          <button className="icon-btn" onClick={close}>×</button>
        </div>
        <div className="modal-body">
          {dialog.mode === 'card' && (
            <div className="entity-preview">
              {prefill || '（空白文字卡）'}
            </div>
          )}

          <label className="field">
            <span>实体名称</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="如：A 公司、李维、收购案"
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter') save()
              }}
            />
          </label>

          <div className="field">
            <span>类型</span>
            <div className="entity-types">
              {ENTITY_TYPES.map((t) => (
                <button
                  key={t.id}
                  className={`entity-type-chip${type === t.id ? ' on' : ''}`}
                  style={{ ['--ec' as string]: t.color }}
                  onClick={() => setType(t.id)}
                >
                  <span />
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="entity-hint">
            {dialog.mode === 'card'
              ? '标记后，这张卡片成为该实体在当前画布里的“一次出现”。同名实体会自动复用。'
              : '实体存放在全局实体库里，可以从左侧拖到任意画布；在不同画布里可以有不同的关系链。'}
          </div>
        </div>
        <div className="modal-foot">
          <button className="btn ghost" onClick={close}>取消</button>
          <button className="btn primary" onClick={save}>
            {dialog.mode === 'card' ? '标记为实体' : '创建实体'}
          </button>
        </div>
      </div>
    </div>
  )
}
