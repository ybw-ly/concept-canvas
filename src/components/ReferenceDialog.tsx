import { useEffect, useMemo, useRef, useState } from 'react'
import { loadGlossary, mergeTerms, parseGlossary, saveGlossary } from '../glossary'
import {
  alignBilingualText,
  emptySource,
  emptyTerm,
  passagesFromPairs,
} from '../references'
import { useStore } from '../store'
import {
  cardPlainText,
  ENTITY_TYPES,
  type SourcePassage,
  type Term,
} from '../types'
import { downloadText } from '../utils/export'

const TYPE_LABELS = Object.fromEntries(ENTITY_TYPES.map((type) => [type.id, type.label]))

export function ReferenceDialog() {
  const dialog = useStore((s) => s.referenceDialog)
  const project = useStore((s) => s.project)
  const openReferences = useStore((s) => s.openReferences)
  const closeReferences = useStore((s) => s.closeReferences)
  const addSources = useStore((s) => s.addSources)
  const updateSource = useStore((s) => s.updateSource)
  const deleteSource = useStore((s) => s.deleteSource)
  const toggleCardSource = useStore((s) => s.toggleCardSource)
  const linkTermToEntity = useStore((s) => s.linkTermToEntity)
  const showToast = useStore((s) => s.showToast)

  const cardId = dialog?.cardId
  const card = cardId
    ? project.boards.flatMap((board) => board.cards).find((item) => item.id === cardId)
    : undefined
  const linkedIds = new Set(card?.sourceIds ?? [])

  const [query, setQuery] = useState('')
  const [onlyLinked, setOnlyLinked] = useState(Boolean(card?.sourceIds?.length))
  const [selectedId, setSelectedId] = useState(card?.sourceIds?.[0] ?? '')
  const [sourceDraft, setSourceDraft] = useState<SourcePassage | null>(null)
  const [showImport, setShowImport] = useState(false)
  const [originalFile, setOriginalFile] = useState<File | null>(null)
  const [translationFile, setTranslationFile] = useState<File | null>(null)
  const [importWork, setImportWork] = useState('')
  const [terms, setTerms] = useState<Term[]>([])
  const [termsLoading, setTermsLoading] = useState(false)
  const [selectedTermId, setSelectedTermId] = useState('')
  const [termDraft, setTermDraft] = useState<Term | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const glossaryFileRef = useRef<HTMLInputElement>(null)

  const tab = dialog?.tab ?? 'sources'

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeReferences()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [closeReferences])

  useEffect(() => {
    if (tab !== 'terms') return
    setTermsLoading(true)
    setError('')
    void loadGlossary()
      .then(setTerms)
      .catch((reason) => setError((reason as Error).message))
      .finally(() => setTermsLoading(false))
  }, [tab])

  const filteredSources = useMemo(() => {
    const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
    return project.sources
      .filter((source) => !onlyLinked || linkedIds.has(source.id))
      .filter((source) => {
        const text = `${source.work} ${source.locator} ${source.original} ${source.translation} ${source.note ?? ''}`.toLocaleLowerCase()
        return words.every((word) => text.includes(word))
      })
      .sort((a, b) => Number(linkedIds.has(b.id)) - Number(linkedIds.has(a.id)) || b.updatedAt - a.updatedAt)
  }, [project.sources, query, onlyLinked, card?.sourceIds?.join(',')])

  const activeSource =
    filteredSources.find((source) => source.id === selectedId) ?? filteredSources[0]

  const filteredTerms = useMemo(() => {
    const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
    return terms.filter((term) => {
      const text = `${term.source} ${term.target} ${term.type} ${term.note ?? ''}`.toLocaleLowerCase()
      return words.every((word) => text.includes(word))
    })
  }, [terms, query])

  const activeTerm = filteredTerms.find((term) => term.id === selectedTermId) ?? filteredTerms[0]

  if (!dialog) return null

  const changeTab = (next: 'sources' | 'terms') => {
    setQuery('')
    setError('')
    setNotice('')
    setSourceDraft(null)
    setTermDraft(null)
    openReferences(next, cardId)
  }

  const saveSource = () => {
    if (!sourceDraft) return
    if (!sourceDraft.work.trim()) {
      setError('请填写资料名称，方便以后按作品查找。')
      return
    }
    if (!sourceDraft.original.trim() && !sourceDraft.translation.trim()) {
      setError('原文和译文至少填写一项。')
      return
    }
    const clean = {
      ...sourceDraft,
      work: sourceDraft.work.trim(),
      locator: sourceDraft.locator.trim(),
      original: sourceDraft.original.trim(),
      translation: sourceDraft.translation.trim(),
      updatedAt: Date.now(),
    }
    if (project.sources.some((source) => source.id === clean.id)) {
      updateSource(clean.id, clean)
    } else {
      addSources([clean])
      if (card) toggleCardSource(card.id, clean.id)
    }
    setSelectedId(clean.id)
    setSourceDraft(null)
    setOnlyLinked(false)
    setError('')
    setNotice(card ? '摘录已保存，并关联到当前卡片。' : '摘录已保存。')
  }

  const removeSource = (source: SourcePassage) => {
    if (!confirm(`删除「${source.work} ${source.locator}」这条摘录？\n所有卡片与它的关联也会一并移除。`)) return
    deleteSource(source.id)
    setSelectedId('')
    setSourceDraft(null)
    setNotice('摘录已删除。')
  }

  const importBilingual = async () => {
    if (!originalFile) {
      setError('请先选择原文文件；译文可以现在导入，也可以以后补充。')
      return
    }
    setBusy(true)
    setError('')
    try {
      const original = await originalFile.text()
      const translation = translationFile ? await translationFile.text() : ''
      const aligned = alignBilingualText(original, translation)
      if (!aligned.pairs.length) {
        throw new Error('原文里没有可导入的段落。')
      }
      const work = importWork.trim() || originalFile.name.replace(/\.[^.]+$/, '')
      const existing = new Map(project.sources.map((source) => [`${source.work}\0${source.locator}`, source]))
      const incoming = passagesFromPairs(work, aligned.pairs)
      const fresh = incoming.filter((source) => !existing.has(`${source.work}\0${source.locator}`))
      let filled = 0
      for (const source of incoming) {
        const current = existing.get(`${source.work}\0${source.locator}`)
        if (current && !current.translation && source.translation) {
          updateSource(current.id, { translation: source.translation })
          filled += 1
        }
      }
      addSources(fresh)
      setOnlyLinked(false)
      setShowImport(false)
      setOriginalFile(null)
      setTranslationFile(null)
      setImportWork('')
      setNotice(
        `新增 ${fresh.length} 个原文段落。` +
          (filled ? `为已有段落补入 ${filled} 条译文。` : '') +
          (incoming.length - fresh.length - filled ? `跳过重复 ${incoming.length - fresh.length - filled} 条。` : '') +
          (aligned.untranslated ? `${aligned.untranslated} 段暂未提供译文，已保留原文锚点。` : '') +
          (aligned.unmatched ? `译文另有 ${aligned.unmatched} 个未匹配标记。` : ''),
      )
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const saveTerm = async () => {
    if (!termDraft) return
    if (!termDraft.source.trim() || !termDraft.target.trim()) {
      setError('术语原文和译文都必须填写。')
      return
    }
    const clean = {
      ...termDraft,
      source: termDraft.source.trim(),
      target: termDraft.target.trim(),
      updatedAt: Date.now(),
    }
    const next = terms.some((term) => term.id === clean.id)
      ? terms.map((term) => (term.id === clean.id ? clean : term))
      : [...terms, clean]
    setBusy(true)
    try {
      await saveGlossary(next)
      setTerms(next)
      setSelectedTermId(clean.id)
      setTermDraft(null)
      setError('')
      setNotice('术语已保存到全库。')
    } catch (reason) {
      setError(`术语保存失败：${(reason as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  const importGlossary = async (file: File) => {
    setBusy(true)
    setError('')
    try {
      const incoming = parseGlossary(await file.text())
      if (!incoming.length) throw new Error('文件里没有可用的 en/zh 或 source/target 术语。')
      const merged = mergeTerms(terms, incoming)
      await saveGlossary(merged.terms)
      setTerms(merged.terms)
      setNotice(`术语导入完成：新增 ${merged.added} 条，跳过重复 ${merged.skipped} 条。`)
    } catch (reason) {
      setError(`术语导入失败：${(reason as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  const removeTerm = async (term: Term) => {
    if (!confirm(`从全库删除术语「${term.source} → ${term.target}」？`)) return
    const next = terms.filter((item) => item.id !== term.id)
    setBusy(true)
    try {
      await saveGlossary(next)
      setTerms(next)
      setSelectedTermId('')
      setTermDraft(null)
      setNotice('术语已删除；已有实体不会被删除。')
    } catch (reason) {
      setError(`术语删除失败：${(reason as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) closeReferences()
    }}>
      <div className="modal reference-modal" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-head">
          <h2>资料与术语</h2>
          <div className="reference-tabs">
            <button className={tab === 'sources' ? 'on' : ''} onClick={() => changeTab('sources')}>
              原文 / 译文
            </button>
            <button className={tab === 'terms' ? 'on' : ''} onClick={() => changeTab('terms')}>
              术语库
            </button>
          </div>
          <button className="icon-btn" onClick={closeReferences} title="关闭">×</button>
        </div>

        <div className="reference-toolbar">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={tab === 'sources' ? '搜索作品、段落号、原文或译文…' : '搜索术语原文、译文、类型或备注…'}
          />
          {tab === 'sources' ? (
            <>
              {card && (
                <button
                  className={`btn sm${onlyLinked ? ' primary' : ''}`}
                  onClick={() => setOnlyLinked((value) => !value)}
                >
                  已关联 {card.sourceIds?.length ?? 0}
                </button>
              )}
              <button className="btn sm" onClick={() => setShowImport((value) => !value)}>
                双语导入
              </button>
              <button className="btn sm primary" onClick={() => setSourceDraft(emptySource())}>
                新建摘录
              </button>
            </>
          ) : (
            <>
              <button className="btn sm" onClick={() => glossaryFileRef.current?.click()} disabled={busy}>
                导入 JSON
              </button>
              <button
                className="btn sm"
                disabled={!terms.length}
                onClick={() => downloadText('weave-glossary.json', JSON.stringify({ version: 1, glossary: terms }, null, 2), 'application/json')}
              >
                导出
              </button>
              <button className="btn sm primary" onClick={() => setTermDraft(emptyTerm())}>
                新建术语
              </button>
            </>
          )}
        </div>

        {(error || notice) && (
          <div className={`reference-message${error ? ' error' : ''}`}>
            {error || notice}
            <button onClick={() => { setError(''); setNotice('') }}>×</button>
          </div>
        )}

        {tab === 'sources' && showImport && (
          <div className="bilingual-import">
            <div className="field">
              <span>作品名称</span>
              <input value={importWork} onChange={(event) => setImportWork(event.target.value)} placeholder="默认使用原文文件名" />
            </div>
            <label className="file-pick">
              <span>原文</span>
              <input type="file" accept=".txt,.md,text/plain,text/markdown" onChange={(event) => setOriginalFile(event.target.files?.[0] ?? null)} />
              <b>{originalFile?.name ?? '选择 .txt / .md'}</b>
            </label>
            <label className="file-pick">
              <span>译文（可后补）</span>
              <input type="file" accept=".txt,.md,text/plain,text/markdown" onChange={(event) => setTranslationFile(event.target.files?.[0] ?? null)} />
              <b>{translationFile?.name ?? '选择 .txt / .md'}</b>
            </label>
            <button className="btn primary sm" onClick={() => void importBilingual()} disabled={busy}>
              {busy ? '正在分段…' : '分段并导入原文'}
            </button>
          </div>
        )}

        {tab === 'sources' ? (
          <div className="reference-split">
            <div className="reference-list">
              {card && (
                <div className="reference-card-context">
                  正在关联卡片：<b>{cardPlainText(card).slice(0, 50) || '空白卡片'}</b>
                </div>
              )}
              {filteredSources.length === 0 ? (
                <div className="reference-empty">
                  {project.sources.length ? '没有匹配的摘录。' : '还没有摘录。可手动新建，或导入带 [[P00001]] 标记的原文与译文。'}
                </div>
              ) : (
                <>
                  {filteredSources.slice(0, 100).map((source) => (
                    <button
                      key={source.id}
                      className={`reference-list-item${activeSource?.id === source.id ? ' active' : ''}`}
                      onClick={() => { setSelectedId(source.id); setSourceDraft(null) }}
                    >
                      <span className="reference-item-title">
                        {linkedIds.has(source.id) && <i title="已关联当前卡片">●</i>}
                        {source.work || '未命名资料'}
                      </span>
                      <span className="reference-item-locator">{source.locator || '无位置标记'}</span>
                      <span className="reference-item-preview">{source.translation || source.original}</span>
                    </button>
                  ))}
                  {filteredSources.length > 100 && (
                    <div className="reference-limit">仅显示前 100 条，请用搜索缩小范围（共 {filteredSources.length} 条）。</div>
                  )}
                </>
              )}
            </div>

            <div className="reference-detail">
              {sourceDraft ? (
                <div className="reference-editor">
                  <div className="reference-form-row">
                    <label className="field">
                      <span>资料名称 *</span>
                      <input autoFocus value={sourceDraft.work} onChange={(event) => setSourceDraft({ ...sourceDraft, work: event.target.value })} placeholder="书名 / 文章名" />
                    </label>
                    <label className="field">
                      <span>位置</span>
                      <input value={sourceDraft.locator} onChange={(event) => setSourceDraft({ ...sourceDraft, locator: event.target.value })} placeholder="章节、页码、[[P00001]]" />
                    </label>
                  </div>
                  <label className="field">
                    <span>原文</span>
                    <textarea className="source-text" value={sourceDraft.original} onChange={(event) => setSourceDraft({ ...sourceDraft, original: event.target.value })} />
                  </label>
                  <label className="field">
                    <span>译文</span>
                    <textarea className="source-text" value={sourceDraft.translation} onChange={(event) => setSourceDraft({ ...sourceDraft, translation: event.target.value })} />
                  </label>
                  <label className="field">
                    <span>备注</span>
                    <input value={sourceDraft.note ?? ''} onChange={(event) => setSourceDraft({ ...sourceDraft, note: event.target.value })} placeholder="翻译说明、概念解释…" />
                  </label>
                  <label className="field">
                    <span>外部链接</span>
                    <input value={sourceDraft.url ?? ''} onChange={(event) => setSourceDraft({ ...sourceDraft, url: event.target.value })} placeholder="https://…（可选）" />
                  </label>
                  <div className="reference-editor-actions">
                    <button className="btn" onClick={() => setSourceDraft(null)}>取消</button>
                    <button className="btn primary" onClick={saveSource}>保存摘录</button>
                  </div>
                </div>
              ) : activeSource ? (
                <>
                  <div className="source-detail-head">
                    <div>
                      <h3>{activeSource.work}</h3>
                      <span>{activeSource.locator || '无位置标记'}</span>
                    </div>
                    <button className="btn sm" onClick={() => setSourceDraft({ ...activeSource })}>编辑</button>
                    <button className="btn sm danger" onClick={() => removeSource(activeSource)}>删除</button>
                  </div>
                  {card && (
                    <button
                      className={`source-link-toggle${linkedIds.has(activeSource.id) ? ' linked' : ''}`}
                      onClick={() => toggleCardSource(card.id, activeSource.id)}
                    >
                      {linkedIds.has(activeSource.id) ? '✓ 已关联当前卡片，点击取消' : '＋ 关联到当前卡片'}
                    </button>
                  )}
                  <div className="bilingual-reading">
                    <section>
                      <h4>原文</h4>
                      <div>{activeSource.original || '（未填写原文）'}</div>
                    </section>
                    <section>
                      <h4>译文</h4>
                      <div>{activeSource.translation || '（未填写译文）'}</div>
                    </section>
                  </div>
                  {(activeSource.note || activeSource.url) && (
                    <div className="source-meta">
                      {activeSource.note && <p>{activeSource.note}</p>}
                      {activeSource.url && (/^https?:\/\//i.test(activeSource.url) ? (
                        <a href={activeSource.url} target="_blank" rel="noreferrer">打开外部出处 ↗</a>
                      ) : <span>{activeSource.url}</span>)}
                    </div>
                  )}
                </>
              ) : (
                <div className="reference-empty">选择一条摘录，在这里并排阅读原文与译文。</div>
              )}
            </div>
          </div>
        ) : (
          <div className="reference-split terms-split">
            <div className="reference-list">
              {termsLoading ? (
                <div className="reference-empty">正在读取共享术语库…</div>
              ) : filteredTerms.length === 0 ? (
                <div className="reference-empty">{terms.length ? '没有匹配的术语。' : '术语库还是空的。可新建术语，或导入现有 en/zh 格式 JSON。'}</div>
              ) : (
                <>
                  {filteredTerms.slice(0, 200).map((term) => (
                    <button
                      key={term.id}
                      className={`reference-list-item term-item${activeTerm?.id === term.id ? ' active' : ''}`}
                      onClick={() => { setSelectedTermId(term.id); setTermDraft(null) }}
                    >
                      <span className="term-source">{term.source}</span>
                      <span className="term-target">{term.target}</span>
                      <span className="term-type">{TYPE_LABELS[term.type] ?? term.type}</span>
                    </button>
                  ))}
                  {filteredTerms.length > 200 && <div className="reference-limit">仅显示前 200 条，请用搜索缩小范围。</div>}
                </>
              )}
            </div>
            <div className="reference-detail">
              {termDraft ? (
                <div className="reference-editor term-editor">
                  <label className="field">
                    <span>术语原文 *</span>
                    <input autoFocus value={termDraft.source} onChange={(event) => setTermDraft({ ...termDraft, source: event.target.value })} placeholder="如：Barrayar" />
                  </label>
                  <label className="field">
                    <span>固定译文 *</span>
                    <input value={termDraft.target} onChange={(event) => setTermDraft({ ...termDraft, target: event.target.value })} placeholder="如：巴雷亚" />
                  </label>
                  <label className="field">
                    <span>类型</span>
                    <select value={termDraft.type} onChange={(event) => setTermDraft({ ...termDraft, type: event.target.value })}>
                      {ENTITY_TYPES.map((type) => <option key={type.id} value={type.id}>{type.label}</option>)}
                      {!ENTITY_TYPES.some((type) => type.id === termDraft.type) && <option value={termDraft.type}>{termDraft.type}</option>}
                    </select>
                  </label>
                  <label className="field">
                    <span>用法 / 备注</span>
                    <textarea value={termDraft.note ?? ''} onChange={(event) => setTermDraft({ ...termDraft, note: event.target.value })} placeholder="固定译法、使用语境、容易混淆的术语…" />
                  </label>
                  <div className="reference-editor-actions">
                    <button className="btn" onClick={() => setTermDraft(null)}>取消</button>
                    <button className="btn primary" onClick={() => void saveTerm()} disabled={busy}>保存术语</button>
                  </div>
                </div>
              ) : activeTerm ? (
                <div className="term-detail">
                  <span className="term-detail-label">原文</span>
                  <h3>{activeTerm.source}</h3>
                  <span className="term-detail-arrow">↓</span>
                  <span className="term-detail-label">固定译文</span>
                  <h2>{activeTerm.target}</h2>
                  <span className="chip neutral">{TYPE_LABELS[activeTerm.type] ?? activeTerm.type}</span>
                  <p>{activeTerm.note || '暂无用法备注。'}</p>
                  <div className="term-linked-entity">
                    {project.entities.find((entity) => entity.termId === activeTerm.id)
                      ? `已关联当前笔记实体：${project.entities.find((entity) => entity.termId === activeTerm.id)?.name}`
                      : '尚未关联到当前笔记的实体。'}
                  </div>
                  <div className="term-actions">
                    <button className="btn primary" onClick={() => {
                      linkTermToEntity(activeTerm)
                      showToast('已关联实体，可从左侧实体库拖入画布')
                    }}>关联到画布实体</button>
                    <button className="btn" onClick={() => setTermDraft({ ...activeTerm })}>编辑</button>
                    <button className="btn danger" onClick={() => void removeTerm(activeTerm)}>删除</button>
                  </div>
                </div>
              ) : (
                <div className="reference-empty">选择一条术语查看详情。</div>
              )}
            </div>
          </div>
        )}

        <div className="modal-foot">
          <span className="library-count">
            {tab === 'sources'
              ? `当前笔记 ${project.sources.length} 条摘录${card ? ` · 当前卡片已关联 ${card.sourceIds?.length ?? 0} 条` : ''}`
              : `全笔记库共用 · ${terms.length} 条术语`}
          </span>
          <div className="foot-spacer" />
          <button className="btn sm" onClick={closeReferences}>关闭</button>
        </div>

        <input
          ref={glossaryFileRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) void importGlossary(file)
            event.target.value = ''
          }}
        />
      </div>
    </div>
  )
}
