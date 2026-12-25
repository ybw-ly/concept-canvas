const http = require('http')
const revision = text => require('crypto').createHash('sha256').update(text).digest('hex')
const fs = require('fs')
const path = require('path')
const { exec } = require('child_process')
const snapshot = require('./snapshot.cjs')
const { createDocumentHandler } = require('./documents.cjs')
const { SECURITY_HEADERS, APP_CSP, sendJson, readBody: readJsonBody, isSameOriginRequest, isUnsafeMethod } = require('./http-utils.cjs')
const { safeNoteRel } = require('./vault-path.cjs')
const { createSearch } = require('./search.cjs')

const PORT = Number(process.env.PORT || 5179)
const ROOT = path.join(__dirname, '..', 'dist')
const APP_URL = `http://localhost:${PORT}/`
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'

// 笔记库根目录：默认 <WORKSPACE>\NoteVault（不在 C/D/H）。可用 WEAVE_VAULT 覆盖。
const VAULT_ROOT = path.resolve(process.env.WEAVE_VAULT || '<WORKSPACE>\\NoteVault')
const VAULT_TRASH = path.join(VAULT_ROOT, '.trash')
const handleDocuments = createDocumentHandler(VAULT_ROOT)
const GLOSSARY_FILE = path.join(VAULT_ROOT, '_references', 'glossary.json')
const MAX_BODY = 256 * 1024 * 1024

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
}

function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true })
}

function safeRel(raw) {
  return safeNoteRel(VAULT_ROOT, raw)
}

function readBody(req) {
  return readJsonBody(req, { limit: MAX_BODY })
}

function listProjects() {
  const out = []
  const walk = (dir, depth) => {
    if (depth > 4) return
    let entries = []
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const ent of entries) {
      if (ent.name.startsWith('.')) continue
      const full = path.join(dir, ent.name)
      if (ent.isDirectory()) {
        walk(full, depth + 1)
        continue
      }
      if (!/\.weave\.json$/i.test(ent.name)) continue
      try {
        const st = fs.statSync(full)
        const p = JSON.parse(fs.readFileSync(full, 'utf8'))
        out.push({
          file: path.relative(VAULT_ROOT, full).split(path.sep).join('/'),
          name: p.name || ent.name.replace(/\.weave\.json$/i, ''),
          id: p.id || '',
          boards: Array.isArray(p.boards) ? p.boards.length : 0,
          entities: Array.isArray(p.entities) ? p.entities.length : 0,
          updatedAt: Number(p.updatedAt) || st.mtimeMs,
          size: st.size,
        })
      } catch {
        // 损坏/非 JSON 文件跳过，不影响整个库
      }
    }
  }
  walk(VAULT_ROOT, 0)
  out.sort((a, b) => b.updatedAt - a.updatedAt)
  return out
}

const { searchVault } = createSearch(VAULT_ROOT)

function validProject(p) {
  return (
    p &&
    p.version === 3 &&
    Array.isArray(p.boards) &&
    typeof p.id === 'string' &&
    p.story &&
    typeof p.story === 'object'
  )
}

function normalizeTerm(raw, index) {
  if (!raw || typeof raw.source !== 'string' || typeof raw.target !== 'string') return null
  const source = raw.source.trim()
  const target = raw.target.trim()
  if (!source || !target) return null
  const now = Date.now()
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : `term_${now.toString(36)}_${index}`,
    source,
    target,
    type: typeof raw.type === 'string' ? raw.type : 'other',
    note: typeof raw.note === 'string' ? raw.note : '',
    createdAt: Number(raw.createdAt) || now,
    updatedAt: Number(raw.updatedAt) || now,
  }
}

async function handleGlossary(req, res) {
  if (req.method === 'GET') {
    let terms = []
    try {
      const parsed = JSON.parse(fs.readFileSync(GLOSSARY_FILE, 'utf8'))
      const rows = Array.isArray(parsed) ? parsed : parsed.terms || parsed.glossary || []
      terms = rows.map(normalizeTerm).filter(Boolean)
    } catch (err) {
      if (err.code !== 'ENOENT') return sendJson(res, 500, { error: '术语库读取失败' })
    }
    sendJson(res, 200, { version: 1, terms })
    return
  }
  if (req.method === 'PUT') {
    const body = await readBody(req)
    if (!Array.isArray(body.terms) || body.terms.length > 50000) {
      return sendJson(res, 400, { error: '术语库格式不正确或条目过多' })
    }
    const terms = body.terms.map(normalizeTerm).filter(Boolean)
    if (terms.length !== body.terms.length) {
      return sendJson(res, 400, { error: '每条术语都必须包含原文和译文' })
    }
    ensureDir(path.dirname(GLOSSARY_FILE))
    const tmp = `${GLOSSARY_FILE}.tmp-${process.pid}`
    try {
      fs.writeFileSync(tmp, JSON.stringify({ version: 1, terms }, null, 2), 'utf8')
      fs.renameSync(tmp, GLOSSARY_FILE)
    } finally {
      fs.rmSync(tmp, { force: true })
    }
    sendJson(res, 200, { ok: true, count: terms.length })
    return
  }
  sendJson(res, 405, { error: '不支持的术语库操作' })
}

async function handleApi(req, res, url) {
  const p = url.pathname

  if (p === '/api/library/info' && req.method === 'GET') {
    sendJson(res, 200, {
      root: VAULT_ROOT,
      version: 1,
      count: listProjects().length,
    })
    return
  }

  if (p === '/api/library' && req.method === 'GET') {
    sendJson(res, 200, { root: VAULT_ROOT, items: listProjects() })
    return
  }

  if (p === '/api/library/search' && req.method === 'GET') {
    const started = Date.now()
    const result = searchVault(url.searchParams.get('q') || '')
    sendJson(res, 200, { ...result, tookMs: Date.now() - started })
    return
  }

  if (p === '/api/library/file' && req.method === 'GET') {
    const s = safeRel(url.searchParams.get('file'))
    if (!s) return sendJson(res, 400, { error: '文件名不合法' })
    try {
      const text = fs.readFileSync(s.full, 'utf8')
      res.setHeader('X-Weave-Revision', revision(text))
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      })
      res.end(text)
    } catch {
      sendJson(res, 404, { error: '笔记不存在' })
    }
    return
  }

  if (p === '/api/library/download' && req.method === 'GET') {
    const s = safeRel(url.searchParams.get('file'))
    if (!s) return sendJson(res, 400, { error: '文件名不合法' })
    try {
      const data = fs.readFileSync(s.full)
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(
          path.basename(s.rel),
        )}`,
      })
      res.end(data)
    } catch {
      sendJson(res, 404, { error: '笔记不存在' })
    }
    return
  }

  if (p === '/api/library/save' && req.method === 'POST') {
    const body = await readBody(req)
    const s = safeRel(body.file)
    if (!s) return sendJson(res, 400, { error: '文件名不合法' })
    if (!validProject(body.project)) {
      return sendJson(res, 400, { error: '不是有效的「织」项目' })
    }
    const current = fs.existsSync(s.full) ? revision(fs.readFileSync(s.full)) : null
    if ((body.expectedRevision ?? null) !== current) {
      return sendJson(res, 409, { error: '文件已被其他窗口修改，请先导出当前画布，再重新打开笔记。' })
    }
    const serialized = JSON.stringify(body.project, null, 2)
    ensureDir(path.dirname(s.full))
    const tmp = `${s.full}.tmp-${process.pid}`
    try {
      fs.writeFileSync(tmp, serialized, 'utf8')
      fs.renameSync(tmp, s.full)
    } finally {
      fs.rmSync(tmp, { force: true })
    }
    sendJson(res, 200, { ok: true, file: s.rel, revision: revision(serialized) })
    return
  }

  if (p === '/api/library/delete' && req.method === 'POST') {
    const body = await readBody(req)
    const s = safeRel(body.file)
    if (!s) return sendJson(res, 400, { error: '文件名不合法' })
    try {
      if (body.expectedRevision && body.expectedRevision !== revision(fs.readFileSync(s.full))) {
        return sendJson(res, 409, { error: '笔记已更新，请重新打开后再删除' })
      }
      ensureDir(VAULT_TRASH)
      const stamp = new Date().toISOString().replace(/[:.]/g, '-')
      fs.renameSync(s.full, path.join(VAULT_TRASH, `${stamp}-${path.basename(s.rel)}`))
      sendJson(res, 200, { ok: true })
    } catch {
      sendJson(res, 404, { error: '笔记不存在' })
    }
    return
  }

  if (p === '/api/library/bundle' && req.method === 'POST') {
    const body = await readBody(req)
    const wanted =
      Array.isArray(body.files) && body.files.length ? body.files : null
    const items = []
    if (wanted) {
      for (const raw of wanted) {
        const s = safeRel(raw)
        if (!s) continue
        try {
          items.push(JSON.parse(fs.readFileSync(s.full, 'utf8')))
        } catch {}
      }
    } else {
      for (const it of listProjects()) {
        const s = safeRel(it.file)
        if (!s) continue
        try {
          items.push(JSON.parse(fs.readFileSync(s.full, 'utf8')))
        } catch {}
      }
    }
    sendJson(res, 200, {
      version: 1,
      kind: 'weave-library',
      exportedAt: Date.now(),
      root: VAULT_ROOT,
      projects: items,
    })
    return
  }

  sendJson(res, 404, { error: '未知的笔记库接口' })
}

function openApp() {
  if (process.env.NO_OPEN) return
  if (fs.existsSync(CHROME)) {
    exec(`"${CHROME}" --app="${APP_URL}" --window-size=1500,940`, (err) => {
      if (err) exec(`cmd /c start "" "${APP_URL}"`)
    })
  } else {
    exec(`cmd /c start "" "${APP_URL}"`)
  }
}

if (!fs.existsSync(path.join(ROOT, 'index.html'))) {
  console.error('dist/index.html 不存在，请先在 weave 目录运行 npm run build')
  process.exit(1)
}

ensureDir(VAULT_ROOT)
ensureDir(VAULT_TRASH)

const handler = (req, res) => {
  const url = new URL(req.url || '/', `http://localhost:${PORT}`)

  // OWASP CSRF：对本地写接口做同源 + 本机 Host 校验（浏览器跨站页面/ DNS rebinding 一律 403）
  if (url.pathname.startsWith('/api/') && isUnsafeMethod(req.method) && !isSameOriginRequest(req)) {
    sendJson(res, 403, { error: '拒绝跨源请求' })
    return
  }

  if (url.pathname.startsWith('/api/documents')) {
    handleDocuments(req, res, url).catch((err) => {
      if (!res.headersSent) {
        const body = JSON.stringify({ error: String(err.message || err) })
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end(body)
      } else res.end()
    })
    return
  }

  if (url.pathname === '/api/glossary') {
    handleGlossary(req, res).catch((err) => {
      if (!res.headersSent) sendJson(res, 500, { error: String(err.message || err) })
      else res.end()
    })
    return
  }

  if (url.pathname.startsWith('/api/library')) {
    handleApi(req, res, url).catch((err) => {
      if (!res.headersSent) sendJson(res, 500, { error: String(err.message || err) })
      else res.end()
    })
    return
  }

  if (url.pathname.startsWith('/api/snapshot')) {
    snapshot.handleApi(req, res, url).catch((err) => {
      if (!res.headersSent) sendJson(res, 500, { error: String(err.message || err) })
      else res.end()
    })
    return
  }

  let rel
  try {
    rel = decodeURIComponent(url.pathname)
  } catch {
    res.writeHead(400)
    res.end('Bad request')
    return
  }
  if (rel === '/') rel = '/index.html'
  const file = path.normalize(path.join(ROOT, rel))
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) {
    res.writeHead(403)
    res.end('Forbidden')
    return
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      fs.readFile(path.join(ROOT, 'index.html'), (e2, html) => {
        if (e2) {
          res.writeHead(404)
          res.end('Not found')
        } else {
          res.writeHead(200, {
            'Content-Type': MIME['.html'],
            'Cache-Control': 'no-cache',
            ...SECURITY_HEADERS,
            'Content-Security-Policy': APP_CSP,
          })
          res.end(html)
        }
      })
      return
    }
    const ext = path.extname(file).toLowerCase()
    const isHtml = ext === '.html'
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      ...SECURITY_HEADERS,
      ...(isHtml ? { 'Content-Security-Policy': APP_CSP } : {}),
    })
    res.end(data)
  })
}

let listening = 0
let settled = false

function onReady() {
  if (settled) return
  settled = true
  console.log(`织 · 概念画布 已启动：${APP_URL}`)
  console.log(`笔记库：${VAULT_ROOT}`)
  if (!process.env.WEAVE_HEADLESS) openApp()
}

function onBusy() {
  if (settled) return
  settled = true
  // 已经有实例在跑，直接打开窗口
  if (!process.env.WEAVE_HEADLESS) openApp()
  setTimeout(() => process.exit(0), 600)
}

// 同时监听 IPv4 / IPv6，保证 http://localhost:5179 无论解析到哪个都能连上
for (const host of ['127.0.0.1', '::1']) {
  const server = http.createServer(handler)
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') onBusy()
    else if (err.code !== 'EADDRNOTAVAIL') console.error(err)
  })
  server.listen(PORT, host, () => {
    listening += 1
    if (listening === 2) onReady()
  })
}

// 某些机器没有启用 IPv6，等一会儿只在 IPv4 上启动也算成功
setTimeout(() => {
  if (listening >= 1) onReady()
}, 900)
