const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const { sendJson, readBody: readJsonBody } = require('./http-utils.cjs')

function createDocumentHandler(vaultRoot) {
  const registryFile = path.join(vaultRoot, '_references', 'documents.json')

  function readRegistry() {
    try {
      const parsed = JSON.parse(fs.readFileSync(registryFile, 'utf8'))
      return Array.isArray(parsed.documents) ? parsed.documents : []
    } catch (err) {
      if (err.code === 'ENOENT') return []
      throw err
    }
  }

  function writeRegistry(documents) {
    fs.mkdirSync(path.dirname(registryFile), { recursive: true })
    const tmp = `${registryFile}.tmp-${process.pid}`
    try {
      fs.writeFileSync(tmp, JSON.stringify({ version: 1, documents }, null, 2), 'utf8')
      fs.renameSync(tmp, registryFile)
    } finally {
      fs.rmSync(tmp, { force: true })
    }
  }

  function serveFile(req, res, doc) {
    if (!doc || !fs.existsSync(doc.path)) return sendJson(res, 404, { error: '电子书不存在或原文件已移动' })
    const stat = fs.statSync(doc.path)
    const range = req.headers.range
    let start = 0
    let end = stat.size - 1
    let status = 200
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range)
      if (!match) {
        res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` })
        res.end()
        return
      }
      if (match[1]) start = Number(match[1])
      if (match[2]) end = Number(match[2])
      if (!match[1] && match[2]) {
        start = Math.max(0, stat.size - Number(match[2]))
        end = stat.size - 1
      }
      if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end >= stat.size || start > end) {
        res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` })
        res.end()
        return
      }
      status = 206
    }
    const headers = {
      'Content-Type': 'application/pdf',
      'Content-Length': end - start + 1,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-cache',
    }
    if (status === 206) headers['Content-Range'] = `bytes ${start}-${end}/${stat.size}`
    res.writeHead(status, headers)
    if (req.method === 'HEAD') res.end()
    else fs.createReadStream(doc.path, { start, end }).pipe(res)
  }

  return async function handleDocuments(req, res, url) {
    if (url.pathname === '/api/documents' && req.method === 'GET') {
      sendJson(res, 200, { version: 1, documents: readRegistry() })
      return
    }
    if (url.pathname === '/api/documents' && req.method === 'POST') {
      const body = await readJsonBody(req, { limit: 1024 * 1024 })
      const filePath = path.resolve(String(body.path || '').trim())
      const title = String(body.title || '').trim() || path.basename(filePath, path.extname(filePath))
      if (!path.isAbsolute(filePath) || path.extname(filePath).toLowerCase() !== '.pdf') {
        return sendJson(res, 400, { error: '请提供本机 PDF 文件的完整路径' })
      }
      if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
        return sendJson(res, 404, { error: '找不到这个 PDF 文件' })
      }
      const documents = readRegistry()
      let doc = documents.find((item) => path.resolve(item.path) === filePath)
      if (!doc) {
        doc = { id: `doc_${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}`, title, path: filePath, type: 'pdf', addedAt: Date.now() }
        documents.push(doc)
        writeRegistry(documents)
      }
      sendJson(res, 200, { document: doc })
      return
    }
    if (url.pathname === '/api/documents/file' && (req.method === 'GET' || req.method === 'HEAD')) {
      const doc = readRegistry().find((item) => item.id === url.searchParams.get('id'))
      serveFile(req, res, doc)
      return
    }
    sendJson(res, 404, { error: '未知的电子书接口' })
  }
}

module.exports = { createDocumentHandler }
