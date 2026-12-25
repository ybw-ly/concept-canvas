// snapshot.cjs — 「导出 HTML 快照（只读）」功能后端（v2 树状图版）
// 输入一份 .weave.json → 机审（隐私/剧透）+ 过滤 → 产出自包含 HTML：
//   分层树目录（按织的 branch 组织）+ 每画布空间重构（卡片按原坐标 + SVG 连线）+ 文字解读
// 纪律：不联网、不写笔记库、不存任何凭据；产物无脚本、无外链
'use strict'
const fs = require('fs')
const path = require('path')
const { sendJson, readBody: readJsonBody } = require('./http-utils.cjs')
const { safeNoteRel } = require('./vault-path.cjs')

const VAULT_ROOT = path.resolve(process.env.WEAVE_VAULT || '<WORKSPACE>\\NoteVault')
const CFG_PATH = path.join(__dirname, 'snapshot-config.json')

const SPOILER_RE = /真相|其实是|实际上|内鬼|假身份|幕后|预埋|下回合|下次|预告|等玩家|玩家不知道|骗玩家|误导|骰|san ?检|理智|成功率|判定|结局|收尾|复盘/
const TRUTH_SIGNAL_RE = /真公爵|假公爵|伪装|终局|唯一血脉|杀死|主使|真实身份|卧底|身份是|其实是|取代|实际统治|制胜|抓捕|真凶/g
const NAME_TRUTH_RE = /真|假|内鬼|幕后/
const PRIVACY_RULES = [
  { rule: '本地路径泄露', re: /[A-Za-z]:[\\/][^"'`\s<>]{2,60}|file:\/\/|\/Users\//g },
  { rule: '网络链接', re: /https?:\/\/[^"'\s<>]{3,120}/g },
  { rule: '邮箱', re: /[A-Za-z0-9._+-]+@[A-Za-z0-9-]+\.[A-Za-z0-9.-]{2,}/g },
  { rule: '长数字串(手机/QQ号风险)', re: /\d{7,}/g },
  { rule: '凭据词', re: /api[_-]?key|apikey|sk-[A-Za-z0-9]|token|password|secret|口令/gi },
  { rule: '现实联络词', re: /微信号|QQ号|支付宝|银行卡|身份证|手机号/g },
]
const ENT_TAG = { person: '人物', place: '地点', org: '组织', event: '事件', concept: '概念' }
const ENT_COLOR = { person: '#e06c75', place: '#6ea8fe', org: '#4fb3a3', concept: '#8b7cf6', event: '#e0a458' }
const TAG_ORDER = ['人物', '地点', '组织', '事件', '概念']
const TONE = {
  paper: { bg: '#f6f1e4', ink: '#2c2a24' },
  white: { bg: '#ffffff', ink: '#23262c' },
  sky: { bg: '#e2ecfb', ink: '#1e2f46' },
  mint: { bg: '#e3f1e2', ink: '#20371f' },
  rose: { bg: '#f9e5e6', ink: '#44201f' },
  sand: { bg: '#fbefc7', ink: '#3c3015' },
  night: { bg: '#242a35', ink: '#e9edf5' },
}
const DEFAULT_TONE = TONE.paper

function loadConfig() {
  try {
    return JSON.parse(fs.readFileSync(CFG_PATH, 'utf8'))
  } catch {
    return {}
  }
}

function playerBlock(project, mode) {
  const cfg = loadConfig()
  const per = (cfg.perNote && cfg.perNote[project.id]) || {}
  if (mode === 'players' && per.blockPlayers) {
    return per.blockReason || '该笔记被标记为 KP 机密：玩家版快照已封（snapshot-config.json 里 blockPlayers）'
  }
  return null
}

function htmlLines(s) {
  if (!s) return []
  let t = String(s)
    .replace(/<\/(?:div|p)>/g, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(?:b|strong)>/gi, '**')
    .replace(/<[^>]+>/g, '')
  t = t
    .replace(/&nbsp;?/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&[a-z]+;/gi, '')
  return t.split('\n').map((x) => x.trim()).filter(Boolean)
}

function firstLine(s, limit = 30) {
  const ls = htmlLines(s)
  let t = ls[0] || ''
  t = t.replace(/\*\*/g, '').replace(/\*/g, '')
  t = t.slice(0, limit).trim()
  return t || '(空卡)'
}

function plainText(s) {
  return htmlLines(s).join(' ')
}

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function collectTexts(project) {
  const out = []
  for (const b of project.boards || []) {
    out.push([b.name || '', '(板概要)', b.summary || ''])
    for (const c of b.cards || []) {
      if (c.kind === 'text') out.push([b.name || '', firstLine(c.html), c.html || ''])
    }
    for (const l of b.links || []) {
      out.push([b.name || '', '(连线)', `连线标签: ${l.label || ''}`])
    }
  }
  for (const e of project.entities || []) {
    out.push(['(实体表)', e.name || '', `${e.name || ''} ${(e.aliases || []).join(' ')}`])
  }
  return out
}

function privacyScan(project) {
  const hits = []
  for (const [where, title, text] of collectTexts(project)) {
    for (const { rule, re } of PRIVACY_RULES) {
      for (const m of String(text).matchAll(re)) {
        hits.push({ rule, board: where, card: title, frag: m[0].slice(0, 60) })
        if (hits.length >= 80) return hits
      }
    }
  }
  return hits
}

function filterBoardSet(project, mode, explicitKeepIds) {
  const cfg = loadConfig()
  const rootId = project.rootId
  const boards = project.boards || []
  if (mode === 'full') {
    return { kept: boards.slice(), droppedBoards: [], droppedCards: [] }
  }
  const per = (cfg.perNote && cfg.perNote[project.id]) || {}
  const rxSrc = per.excludeBoardRegex || cfg.defaultBoardRegex || '主线|暗线|悬念|线索链|KP|下次查|预告'
  const rx = rxSrc ? new RegExp(rxSrc) : null
  const names = new Set(per.excludeBoards || [])
  const droppedBoards = []
  let keptIds
  if (Array.isArray(explicitKeepIds) && explicitKeepIds.length) {
    keptIds = new Set([rootId, ...explicitKeepIds.filter(Boolean)])
    for (const b of boards) {
      if (b.id === rootId || keptIds.has(b.id)) continue
      droppedBoards.push({ name: b.name || '', reason: '手动勾选未包含' })
    }
  } else {
    keptIds = new Set([rootId])
    for (const b of boards) {
      if (b.id === rootId) continue
      const nm = b.name || ''
      let reason = null
      if (names.has(nm)) reason = '配置点名剔除'
      else if (rx && rx.test(nm)) reason = `命中板级剔则 /${rxSrc}/`
      if (reason) droppedBoards.push({ name: nm, reason })
      else keptIds.add(b.id)
    }
  }
  const droppedNames = new Set(droppedBoards.map((d) => d.name))
  const kept = []
  const droppedCards = []
  for (const b of boards) {
    if (!keptIds.has(b.id)) continue
    const isRoot = b.id === rootId
    const keepCards = []
    for (const c of b.cards || []) {
      if (c.kind !== 'text') continue
      const title = firstLine(c.html)
      const plain = plainText(c.html)
      if (SPOILER_RE.test(title) || SPOILER_RE.test(plain)) {
        droppedCards.push({ board: b.name || '', title, reason: '命中剧透标记' })
        continue
      }
      if (isRoot) {
        const m = plain.match(/下钻[:：]\s*([^\n-]+)/)
        const target = m ? m[1].trim() : ''
        if (target && Array.from(droppedNames).some((dn) => dn && (dn.includes(target) || target.includes(dn)))) {
          droppedCards.push({ board: b.name || '', title, reason: '干线卡对应板已剔' })
          continue
        }
      }
      keepCards.push(c)
    }
    const keepIds = new Set(keepCards.map((c) => c.id))
    const keptLinks = (b.links || []).filter((l) => keepIds.has(l.from) && keepIds.has(l.to))
    kept.push({ ...b, cards: keepCards, links: keptLinks })
  }
  return { kept, droppedBoards, droppedCards }
}

function truthSignals(keptBoards) {
  const hits = []
  for (const b of keptBoards) {
    for (const c of b.cards || []) {
      if (c.kind !== 'text') continue
      const plain = plainText(c.html)
      const words = Array.from(new Set(plain.match(TRUTH_SIGNAL_RE) || [])).sort()
      if (words.length) hits.push({ board: b.name || '', title: firstLine(c.html), words: words.slice(0, 6).join(',') })
      if (hits.length >= 60) return hits
    }
  }
  return hits
}

function spoilerFlags(project) {
  const flagged = []
  for (const b of project.boards || []) {
    for (const c of b.cards || []) {
      if (c.kind !== 'text') continue
      const words = Array.from(
        new Set([...(firstLine(c.html).match(SPOILER_RE) || []), ...(plainText(c.html).match(SPOILER_RE) || [])]),
      ).sort()
      if (words.length) flagged.push({ board: b.name || '', title: firstLine(c.html), words: words.slice(0, 6).join(',') })
    }
  }
  return flagged
}

// ---------- 渲染基础 ----------
function cardTitleOf(project, card, entMap) {
  if (card.entityId && entMap.get(card.entityId)) {
    const e = entMap.get(card.entityId)
    return {
      tag: ENT_TAG[e.type] || '概念',
      title: e.name || '',
      body: card.html || '',
      type: e.type || '',
      color: e.color || ENT_COLOR[e.type] || '#8b94a7',
    }
  }
  const ls = htmlLines(card.html)
  return {
    tag: '',
    title: (ls[0] || firstLine(card.html)).replace(/\*\*/g, '').slice(0, 40),
    body: card.html || '',
    type: '',
    color: '',
  }
}

function anchorXY(card, anchor, which) {
  const x = card.x || 0
  const y = card.y || 0
  const w = card.w || 260
  const h = card.h || 140
  const side = (anchor && anchor.side) || (which === 'from' ? 'right' : 'left')
  const t = typeof (anchor && anchor.t) === 'number' ? anchor.t : 0.5
  if (side === 'left') return [x, y + h * t]
  if (side === 'right') return [x + w, y + h * t]
  if (side === 'top') return [x + w * t, y]
  return [x + w * t, y + h]
}

function edgeD(path) {
  const [x1, y1, x2, y2] = path
  const dx = x2 - x1
  const dy = y2 - y1
  const dist = Math.sqrt(dx * dx + dy * dy) || 1
  const k = Math.min(180, dist * 0.35)
  return `M ${x1} ${y1} C ${x1 + (dx / dist) * k} ${y1 + (dy / dist) * k}, ${x2 - (dx / dist) * k} ${y2 - (dy / dist) * k}, ${x2} ${y2}`
}

const COLOR_SEQ = ['#8b94a7', '#e0a458', '#e06c75', '#4fb3a3', '#8b7cf6', '#6ea8fe', '#d99a9a', '#8b7fa8']
function colorKey(c) {
  const i = COLOR_SEQ.indexOf(c)
  return i >= 0 ? `m${i}` : `mx${String(c).replace(/[^a-z0-9]/gi, '')}`
}

function renderStage(b, project, entMap) {
  const cards = (b.cards || []).filter((c) => c.kind === 'text')
  if (!cards.length) return ''
  const minX = Math.min(...cards.map((c) => c.x || 0)) - 40
  const minY = Math.min(...cards.map((c) => c.y || 0)) - 30
  const maxX = Math.max(...cards.map((c) => (c.x || 0) + (c.w || 260))) + 40
  const maxY = Math.max(...cards.map((c) => (c.y || 0) + (c.h || 140))) + 30
  const W = maxX - minX
  const H = maxY - minY
  const VW = 1480
  const S = Math.min(1.1, VW / W)
  const holders = new Map()
  for (const c of cards) holders.set(c.id, c)

  // 卡片（HTML 层，按缩放铺）
  const cardEls = []
  for (const c of cards) {
    const tone = TONE[c.color] || DEFAULT_TONE
    const info = cardTitleOf(project, c, entMap)
    const left = Math.round((c.x - minX) * S)
    const top = Math.round((c.y - minY) * S)
    const w = Math.round((c.w || 260) * S)
    const h = Math.round((c.h || 140) * S)
    const border = info.color || (tone.ink === '#e9edf5' ? '#4a5364' : '#c9c0a8')
    const bodyLines = htmlLines(info.body)
      .filter((ln) => ln.replace(/\*/g, '').trim() !== info.title)
      .filter((ln) => !(ln.startsWith('→') && ln.includes('下钻')))
      .slice(0, 4)
      .map((ln) => esc(ln.replace(/^[·-]\s*/, '')))
    cardEls.push(
      `<div class="mini" style="left:${left}px;top:${top}px;width:${w}px;height:${h}px;background:${tone.bg};color:${tone.ink};border-top:3px solid ${border}">` +
        `<div class="mini-t">${info.tag && S > 0.32 ? `<span class="mini-chip" style="background:${info.color}">${esc(info.tag)}</span>` : ''}${esc(info.title)}</div>` +
        (bodyLines.length ? `<div class="mini-b">${bodyLines.join('<br>')}</div>` : '') +
        `</div>`,
    )
  }

  // 连线（SVG 层，viewBox 用原始坐标，随容器一起缩放）
  const markerDefs = []
  const seenColors = new Set()
  const edges = []
  for (const l of b.links || []) {
    const A = holders.get(l.from)
    const B = holders.get(l.to)
    if (!A || !B) continue
    const col = l.color || '#8b94a7'
    const mk = colorKey(col)
    if (!seenColors.has(mk)) {
      seenColors.add(mk)
      markerDefs.push(
        `<marker id="arw-${mk}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${esc(col)}"/></marker>`,
      )
    }
    const p1 = anchorXY(A, l.fromAnchor, 'from')
    const p2 = anchorXY(B, l.toAnchor, 'to')
    const sw = 2.6 * Math.max(1, Math.abs(l.strength || 1))
    const dash = l.dashed || (l.strength || 1) < 0 ? ` stroke-dasharray="14 10"` : ''
    edges.push(
      `<path d="${edgeD([...p1, ...p2])}" fill="none" stroke="${esc(col)}" stroke-width="${sw}" stroke-opacity="0.75" marker-end="url(#arw-${mk})"${dash}/>` +
        (l.label
          ? `<text x="${(p1[0] + p2[0]) / 2}" y="${(p1[1] + p2[1]) / 2 - 8}" font-size="30" fill="${esc(col)}" stroke="#fafaf7" stroke-width="9" paint-order="stroke" text-anchor="middle" font-weight="600">${esc(l.label)}</text>`
          : ''),
    )
  }

  const svg = edges.length
    ? `<svg class="stage-svg" width="100%" height="100%" viewBox="${minX} ${minY} ${W} ${H}" preserveAspectRatio="xMidYMid meet"><defs>${markerDefs.join('')}</defs>${edges.join('')}</svg>`
    : ''
  const stageW = Math.round(W * S)
  const stageH = Math.round(H * S)
  return (
    `<details class="stagemap" open><summary>🗺 画布全貌（按原布局重构；可 Ctrl+滚轮缩放）</summary>` +
    `<div class="stage-scroll"><div class="stage" style="width:${stageW}px;height:${stageH}px">${svg}${cardEls.join('')}</div></div></details>`
  )
}

function boardTree(project, keptBoards) {
  const root = (project.boards || []).find((b) => b.id === project.rootId)
  const branches = (root && root.branches) || []
  const byBranch = new Map()
  const extras = []
  const keptIds = new Set(keptBoards.map((b) => b.id))
  for (const b of keptBoards) {
    if (b.id === project.rootId) continue
    const br = b.branchId && branches.find((x) => x.id === b.branchId)
    if (br) {
      if (!byBranch.has(br.id)) byBranch.set(br.id, { name: br.name, arr: [] })
      byBranch.get(br.id).arr.push(b)
    } else extras.push(b)
  }
  const idxOf = new Map(keptBoards.map((b, i) => [b.id, i]))
  const L = []
  let n = 0
  L.push('<details class="btree" open><summary>🗂 分层树（像织左侧那样按分支组织）</summary><div class="bt">')
  if (root && keptIds.has(root.id)) {
    L.push(`<a class="bt-root" href="#sec0">▣ ${esc(root.name || '(总览)')}</a>`)
    n = 1
  }
  for (const { name, arr } of byBranch.values()) {
    arr.sort((a, b) => (a.order || 0) - (b.order || 0))
    L.push(`<div class="bt-branch">■ ${esc(name || '(分支)')}</div>`)
    for (const b of arr) {
      const i = idxOf.get(b.id)
      if (i == null) continue
      L.push(`<a class="bt-item" href="#sec${i}">├ ${esc(b.name || '')}</a>`)
      n++
    }
  }
  if (extras.length) {
    L.push('<div class="bt-branch">■ 其他画布</div>')
    for (const b of extras) {
      const i = idxOf.get(b.id)
      if (i == null) continue
      L.push(`<a class="bt-item" href="#sec${i}">├ ${esc(b.name || '')}</a>`)
      n++
    }
  }
  L.push(`</div><div class="bt-note">${n + (root && keptIds.has(root.id) ? 1 : 0)} 张画布 · 点名字直达</div></details>`)
  return L.join('')
}

const SNAPSHOT_CSS = `:root{--ink:#26292e;--dim:#8a8f98;--accent:#5b4bc4;--line:#e6e6ee;--bg:#fafaf7;--panel:#f3f3ef}
*{box-sizing:border-box}
body{font-family:"Microsoft YaHei",system-ui,sans-serif;max-width:920px;margin:0 auto;padding:24px 16px 60px;color:var(--ink);background:var(--bg);line-height:1.85;font-size:15px}
.banner{border:1px solid #e8d9b8;background:#fdf6e7;color:#8a6d2f;border-radius:10px;padding:10px 14px;font-size:12.5px;margin:10px 0 4px}
.banner.warn{border-color:#eec9c4;background:#fdf0ee;color:#a05750}
h1{font-size:22px;border-bottom:2px solid var(--accent);padding-bottom:8px;margin:14px 0 6px}
.meta{color:var(--dim);font-size:12px;margin-bottom:14px}
.btree{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:8px 14px;margin:12px 0;position:sticky;top:8px;z-index:5;max-height:260px;overflow:auto}
.btree summary{font-weight:700;font-size:12.5px;color:#5b4bc4;cursor:pointer}
.bt{padding:6px 0 2px}
.bt a{display:block;color:#3a3568;text-decoration:none;font-size:13px;padding:2px 4px 2px 10px;border-radius:6px}
.bt a:hover{background:#e9e7fb;text-decoration:underline}
.bt-root{font-weight:700}
.bt-branch{font-size:12px;font-weight:700;color:#6a6f7c;margin:8px 0 2px}
.bt-note{font-size:11px;color:var(--dim);margin-top:6px}
h2{font-size:18px;color:#4a3fb5;border-bottom:1px solid var(--line);padding-bottom:6px;margin:30px 0 10px}
h3{font-size:15px;margin:18px 0 6px}
.chip{display:inline-block;font-size:11px;padding:0 8px;border-radius:10px;background:#eceafc;color:#5b4bc4;margin-right:6px;vertical-align:1.5px}
ul{margin:4px 0 14px;padding-left:22px}
li{margin:3px 0}
.rel{color:#6b6f76;font-size:13.5px}
.stagemap{background:#ffffff;border:1px solid var(--line);border-radius:12px;margin:12px 0 20px;overflow:hidden}
.stagemap summary{font-size:12.5px;color:#5b4bc4;padding:9px 14px;cursor:pointer;background:var(--panel);font-weight:600}
.stage-scroll{overflow-x:auto;padding:10px}
.stage{position:relative;margin:0 auto}
.stage-svg{position:absolute;left:0;top:0;pointer-events:none}
.mini{position:absolute;border-radius:9px;box-shadow:0 1px 4px rgba(40,40,60,.14);overflow:hidden;padding:6px 8px}
.mini-t{font-weight:700;font-size:12px;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.mini-chip{display:inline-block;font-size:9px;padding:0 6px;border-radius:8px;color:#fff;margin-right:4px;vertical-align:1px}
.mini-b{font-size:10px;line-height:1.45;margin-top:3px;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden;opacity:.92}
.laws{font-size:11.5px;color:#9aa0a8;border-top:1px solid var(--line);margin-top:44px;padding-top:12px}
@media (max-width:720px){ .btree{position:static;max-height:200px} }`

function summaryOk(project, b, mode) {
  if (mode !== 'players') return true
  const cfg = loadConfig()
  const per = (cfg.perNote && cfg.perNote[project.id]) || {}
  const rxSrc = per.excludeBoardRegex || cfg.defaultBoardRegex || '主线|暗线|悬念|线索链|KP|下次查|预告'
  const plain = plainText(b.summary || '')
  if (SPOILER_RE.test(plain) || ( rxSrc && new RegExp(rxSrc).test(plain))) return false
  return true
}

function buildHtml(project, keptBoards, mode, titleOverride) {
  const title = esc(titleOverride || project.name || '织笔记')
  const now = new Date()
  const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  const modeLabel = mode === 'full' ? '整份（含全部内容）' : '玩家版（已过滤）'
  const entMap = new Map((project.entities || []).map((e) => [e.id, e]))
  const keptIds = new Set(keptBoards.map((b) => b.id))
  let ents = (project.entities || []).filter((e) => (project.boards || []).some((b) => keptIds.has(b.id) && (b.cards || []).some((c) => c.entityId === e.id)))
  if (mode === 'players') ents = ents.filter((e) => !NAME_TRUTH_RE.test(e.name || ''))
  ents.sort((a, b) => ((ENT_TAG[a.type] || '概念') + (a.name || '')).localeCompare((ENT_TAG[b.type] || '概念') + (b.name || '')))

  const H = []
  H.push(`<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8">`)
  H.push(`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">`)
  H.push(`<meta name="viewport" content="width=device-width, initial-scale=1">`)
  H.push(`<meta name="referrer" content="no-referrer">`)
  H.push(`<title>${title}</title><style>${SNAPSHOT_CSS}</style></head><body>`)
  H.push(
    `<div class="banner${mode === 'full' ? ' warn' : ''}">🔒 只读快照 · ${esc(modeLabel)} · 由「织 · 概念画布」导出于 ${stamp} · 仅限群内浏览，请勿转发群外${mode === 'full' ? ' · <b>含 KP 视角，注意剧透风险</b>' : ''}</div>`,
  )
  H.push(`<h1>${title}</h1>`)
  H.push(`<div class="meta">${esc(project.name || '')} · ${keptBoards.length} 张画布 · 树状目录 + 画布全貌 + 文字解读三层</div>`)

  // 分层树（织同款分支组织）
  H.push(boardTree(project, keptBoards))

  // 每画布：空间重构 + 文字解读
  keptBoards.forEach((b, i) => {
    const p = (b && b.period) || {}
    const lab = p.label || ''
    const seg = [p.start, p.end].filter(Boolean)
    let hdr = b.name || ''
    if (lab && (lab.includes('~') || lab.includes('->') || lab.includes('～'))) hdr += `（${lab}）`
    else if (seg.length || lab) hdr += `（${[...seg, lab].filter(Boolean).join(' / ')}）`
    H.push(`<h2 id="sec${i}">${esc(hdr)}</h2>`)
    if (b.summary && summaryOk(project, b, mode)) {
      H.push(`<div class="meta">${esc(b.summary)}</div>`)
    }
    const stage = renderStage(b, project, entMap)
    if (stage) H.push(stage)
    for (const c of b.cards || []) {
      const info = cardTitleOf(project, c, entMap)
      H.push(`<h3>${info.tag ? `<span class="chip">${esc(info.tag)}</span>` : ''}${esc(info.title)}</h3>`)
      H.push('<ul>')
      let first = true
      for (const ln of htmlLines(info.body)) {
        if (ln.replace(/\*/g, '').trim() === info.title && first) {
          first = false
          continue
        }
        first = false
        if (ln.startsWith('→') && ln.includes('下钻')) continue
        H.push(`<li>${esc(ln.replace(/^[·-]\s*/, '')).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')}</li>`)
      }
      H.push('</ul>')
    }
    const links = []
    for (const l of b.links || []) {
      const A = (b.cards || []).find((x) => x.id === l.from)
      const B = (b.cards || []).find((x) => x.id === l.to)
      if (!A || !B) continue
      const a = cardTitleOf(project, A, entMap).title
      const bt = cardTitleOf(project, B, entMap).title
      if (a === bt) continue
      links.push(`<li class="rel">${esc(a)} →${l.label ? `（${esc(l.label)}）` : ''} ${esc(bt)}</li>`)
    }
    if (links.length) H.push(`<h3>关系（${links.length}）</h3><ul>${links.join('')}</ul>`)
  })

  // 速查目录（文末）
  if (ents.length) {
    H.push(`<h2 id="roster">速查目录</h2>`)
    const byType = {}
    for (const e of ents) (byType[ENT_TAG[e.type] || '概念'] = byType[ENT_TAG[e.type] || '概念'] || []).push(e)
    for (const tag of TAG_ORDER) {
      const arr = byType[tag]
      if (!arr || !arr.length) continue
      H.push(
        `<ul><li><span class="chip">${tag}</span> ${esc(
          arr
            .map((e) => {
              const nm = e.name || ''
              return mode !== 'players' && (e.aliases || []).length ? `${nm}（${e.aliases.join('/')}）` : nm
            })
            .join('、'),
        )}</li></ul>`,
      )
    }
  }
  H.push(`<div class="laws">本页为静态只读快照：无脚本、无外链、不收集任何信息。与笔记主库是两个版本，后续更新以群里最新一版为准。</div>`)
  H.push('</body></html>')
  return H.join('')
}

function buildAuditText(scanResult) {
  const { mode, name, boards, droppedBoards, droppedCards, privacy, signals } = scanResult
  const L = []
  L.push(`# 快照审计报告：${name}（${mode === 'full' ? '整份' : '玩家版'}）`)
  L.push('')
  L.push(`- 生成时点：${new Date().toLocaleString('zh-CN')}`)
  L.push(`- 画布：保留 ${boards.filter((b) => b.kept).length} / 共 ${boards.length} 张`)
  L.push('')
  L.push('## 一、隐私机审')
  if (privacy.hits.length) {
    L.push('**有隐私异常，处理完再丢群：**')
    for (const h of privacy.hits.slice(0, 30)) L.push(`- ${h.rule} @ ${h.board} › ${h.card} › ${h.frag}`)
  } else {
    L.push('未检出：本地路径 / URL / 邮箱 / 长数字串 / 凭据词 / 现实联络词。')
  }
  if (privacy.images) L.push(`- 另有 ${privacy.images} 张内嵌图片未导出（快照为纯文字）。`)
  if (privacy.storyNotes) L.push(`- 故事线层有 ${privacy.storyNotes} 条自由便签未导出。`)
  L.push('')
  L.push('## 二、剧透处理')
  if (mode === 'players') {
    L.push('剔除板：')
    for (const d of droppedBoards) L.push(`- ${d.name}（${d.reason}）`)
    L.push('')
    L.push(`剔除卡：${droppedCards.length} 张`)
    for (const d of droppedCards) L.push(`- 【${d.board}】${d.title}（${d.reason}）`)
    L.push('')
    L.push('## 三、残留真相嫌疑（丢群前逐条人工裁决！）')
    if (signals.length) {
      for (const s of signals) L.push(`- 【${s.board}】${s.title} ← 命中：${s.words}`)
      L.push('')
      L.push('命中≠一定剧透，但丢群前逐条判断；画布整体若是 KP 全局图，机械过滤不能当作免责。')
    } else {
      L.push('关键词层未检出——仍建议全文扫一遍。')
    }
  } else {
    L.push('**整份模式：包含 KP 视角与真相，剧透不可回收；确认群里都是自己人再丢。**')
    for (const f of scanResult.spoilerFlags.slice(0, 25)) L.push(`- 【${f.board}】${f.title}（${f.words}）`)
  }
  L.push('')
  L.push('## 四、丢群步骤')
  L.push('1. 下载 .html 快照到本地。')
  L.push('2. 把这个 .html 文件直接发进跑团群（群文件即可），群友浏览器打开只读看。')
  L.push('3. 更新就再导一版新的发群里；不要转发出群。')
  L.push('')
  L.push('> 纪律：快照与笔记主库分叉，改动回流需手工搬；不在自动化里存 QQ/微信登录态。')
  return L.join('\n')
}

function scanProject(project, mode) {
  const privacy = {
    hits: privacyScan(project),
    images: Object.keys(project.assets || {}).length,
    storyNotes: (project.story && project.story.notes && project.story.notes.length) || 0,
  }
  const rootId = project.rootId
  const { kept, droppedBoards, droppedCards } = filterBoardSet(project, mode, null)
  const keptIds = new Set(kept.map((b) => b.id))
  const boards = (project.boards || []).map((b) => ({
    id: b.id,
    name: b.name || '',
    cards: (b.cards || []).length,
    kept: keptIds.has(b.id),
    isRoot: b.id === rootId,
  }))
  const signals = mode === 'players' ? truthSignals(kept) : []
  const base = {
    name: project.name || '',
    mode,
    boards,
    droppedBoards,
    droppedCards,
    privacy,
    signals,
    spoilerFlags: mode === 'full' ? spoilerFlags(project) : [],
  }
  base.auditText = buildAuditText(base)
  return base
}

function readNoteFull(relPath) {
  // 与 /api/library 共用 safeNoteRel：resolve + 前缀校验 + .weave.json 后缀 + 隐藏段拒绝
  const s = safeNoteRel(VAULT_ROOT, relPath)
  if (!s) throw new Error('文件名不合法')
  const raw = fs.readFileSync(s.full, 'utf8')
  const project = JSON.parse(raw)
  if (project.version !== 3) throw new Error('仅支持织 v3 笔记')
  return project
}

function readMiniBody(req) {
  return readJsonBody(req, { limit: 16 * 1024 * 1024 })
}

function fileNameOf(title) {
  return `${String(title || '织笔记').replace(/[\\/:*?"<>|\r\n\s]+/g, '_').slice(0, 60) || '织笔记'}_快照.html`
}

async function handleApi(req, res, url) {
  const p = url.pathname
  const reply = (status, obj) => sendJson(res, status, obj)
  if (p === '/api/snapshot/scan' && req.method === 'POST') {
    const body = await readMiniBody(req)
    const rel = String(body.file || '')
    const mode = body.mode === 'full' ? 'full' : 'players'
    if (!rel) return reply(400, { error: '文件名不合法' })
    let project
    try {
      project = readNoteFull(rel)
    } catch (e) {
      return reply(400, { error: `读取失败：${e.message}` })
    }
    const block = playerBlock(project, mode)
    if (block) {
      return reply(200, {
        name: project.name || '',
        mode,
        boards: [],
        droppedBoards: [],
        droppedCards: [],
        privacy: { hits: [], images: 0, storyNotes: 0 },
        signals: [],
        spoilerFlags: [],
        blocked: true,
        blockReason: block,
        auditText: `# 快照被拦：${project.name}\n\n${block}\n\n（要分享这份，用模式里的「整份」，并确认群里都是 KP。）`,
      })
    }
    return reply(200, scanProject(project, mode))
  }
  if (p === '/api/snapshot/html' && req.method === 'GET') {
    const rel = url.searchParams.get('file') || ''
    const mode = url.searchParams.get('mode') === 'full' ? 'full' : 'players'
    const boardIds = (url.searchParams.get('boards') || '').split(',').filter(Boolean)
    if (!rel) return reply(400, { error: '文件名不合法' })
    let project
    try {
      project = readNoteFull(rel)
    } catch (e) {
      return reply(400, { error: `读取失败：${e.message}` })
    }
    const block = playerBlock(project, mode)
    if (block) return reply(400, { error: block })
    const parts = filterBoardSet(project, mode, mode === 'players' ? boardIds : null)
    if (!parts.kept.length) return reply(400, { error: '没有可导出的画布（玩家版规则剔除了全部画布）' })
    const html = buildHtml(project, parts.kept, mode)
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Disposition': `attachment; filename="snapshot.html"; filename*=UTF-8''${encodeURIComponent(fileNameOf(project.name))}`,
      'Cache-Control': 'no-store',
    })
    return res.end(html)
  }
  return reply(404, { error: '未知的快照接口' })
}

module.exports = { handleApi, scanProject, filterBoardSet, buildHtml }
