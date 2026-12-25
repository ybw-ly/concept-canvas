'use strict'
// 笔记库相对路径的唯一校验实现（server.cjs 与 snapshot.cjs 共用）
// 依据：OWASP Path Traversal Prevention Cheat Sheet —— resolve 后校验前缀在库根内。
const path = require('path')

/**
 * @param {string} vaultRoot 绝对路径的笔记库根
 * @param {unknown} raw 用户传入的相对路径（/ 或 \ 分隔）
 * @returns {{ rel: string, full: string } | null}
 */
function safeNoteRel(vaultRoot, raw) {
  const root = path.resolve(vaultRoot)
  const rel = String(raw || '').replace(/\\/g, '/').trim()
  if (!rel || rel.startsWith('/') || rel.includes('\0')) return null
  // Windows 盘符绝对路径（C:/...）一律拒绝
  if (/^[A-Za-z]:/.test(rel)) return null
  const parts = rel.split('/')
  if (
    parts.some(
      (p) =>
        !p ||
        p === '.' ||
        p === '..' ||
        /[\\/:*?"<>|]/.test(p) ||
        p.startsWith('.'),
    )
  ) {
    return null
  }
  if (!/\.weave\.json$/i.test(parts[parts.length - 1])) return null
  const full = path.resolve(root, ...parts)
  if (!full.startsWith(root + path.sep)) return null
  return { rel: parts.join('/'), full }
}

module.exports = { safeNoteRel }
