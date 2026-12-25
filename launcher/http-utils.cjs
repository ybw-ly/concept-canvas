'use strict'
// 所有本地服务路由共用的 HTTP 小工具（请求体、JSON 响应、同源校验、安全响应头）
// 依据：OWASP CSRF Prevention Cheat Sheet（Origin / Fetch Metadata）、MDN CSP。

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
}

const APP_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
].join('; ')

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...SECURITY_HEADERS,
  })
  res.end(body)
}

function readBody(req, { limit = 1024 * 1024, tooLarge = '请求体过大' } = {}) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    let done = false
    const fail = (err) => {
      if (done) return
      done = true
      reject(err)
    }
    req.on('data', (c) => {
      if (done) return
      size += c.length
      if (size > limit) {
        fail(new Error(tooLarge))
        req.destroy()
        return
      }
      chunks.push(c)
    })
    req.on('end', () => {
      if (done) return
      done = true
      const text = Buffer.concat(chunks).toString('utf8')
      if (!text) return resolve({})
      try {
        resolve(JSON.parse(text))
      } catch {
        reject(new Error('JSON 解析失败'))
      }
    })
    req.on('error', fail)
  })
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])

/** Host 头必须是本机回环，挡住 DNS rebinding 把本地 API 当成远程同源 */
function isLocalHost(req) {
  const host = String(req.headers.host || '').trim().toLowerCase()
  if (!host) return true // 非浏览器/测试直连没有 Host
  const name = host.startsWith('[') ? host.slice(0, host.indexOf(']') + 1) : host.split(':')[0]
  return LOCAL_HOSTS.has(name)
}

/**
 * 写请求的同源校验：
 * 1) Sec-Fetch-Site 存在时只允许 same-origin / none；
 * 2) Origin 存在时必须与 Host 一致（Origin: null 视为跨源）。
 * 两者都没有（curl 等非浏览器客户端）放行，保持命令行工具可用。
 */
function isSameOriginRequest(req) {
  if (!isLocalHost(req)) return false
  const site = req.headers['sec-fetch-site']
  if (typeof site === 'string' && site !== 'same-origin' && site !== 'none') return false
  const origin = req.headers.origin
  if (!origin) return true
  try {
    const u = new URL(origin)
    return u.host.toLowerCase() === String(req.headers.host || '').toLowerCase()
  } catch {
    return false
  }
}

function isUnsafeMethod(method) {
  const m = String(method || 'GET').toUpperCase()
  return m !== 'GET' && m !== 'HEAD' && m !== 'OPTIONS'
}

module.exports = {
  SECURITY_HEADERS,
  APP_CSP,
  sendJson,
  readBody,
  isLocalHost,
  isSameOriginRequest,
  isUnsafeMethod,
}
