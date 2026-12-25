// 织 launcher 回归测试（Node 24 内置 node:test，零依赖）
// 运行：node --test tests/launcher.test.cjs
'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const http = require('node:http')
const { spawn } = require('node:child_process')

const ROOT = path.resolve(__dirname, '..')
const { safeNoteRel } = require(path.join(ROOT, 'launcher/vault-path.cjs'))
const { readBody, isSameOriginRequest, isLocalHost, isUnsafeMethod, APP_CSP } = require(path.join(ROOT, 'launcher/http-utils.cjs'))
const { stripHtml, buildSearchDoc, scoreRecord, makeSnippet, createSearch } = require(path.join(ROOT, 'launcher/search.cjs'))
const snapshot = require(path.join(ROOT, 'launcher/snapshot.cjs'))

const VAULT = path.join(os.tmpdir(), 'weave_vault_probe')
const VAULT_OTHER = VAULT + '2'

test('safeNoteRel：只放行库内 .weave.json 相对路径', () => {
  const ok = safeNoteRel(VAULT, '主题/我的笔记.weave.json')
  assert.ok(ok)
  assert.equal(ok.rel, '主题/我的笔记.weave.json')
  assert.ok(ok.full.startsWith(path.resolve(VAULT) + path.sep))

  const bad = [
    '',
    '..',
    '../x.weave.json',
    'a/../../x.weave.json',
    '..\\x.weave.json',
    '/etc/x.weave.json',
    'C:/Windows/x.weave.json',
    'C:\\Windows\\x.weave.json',
    '.hidden/x.weave.json',
    '.weave.json',
    'a/b.md',
    'a/b.weave.json\0',
    'a/b:c.weave.json',
    'a//b.weave.json',
  ]
  for (const raw of bad) assert.equal(safeNoteRel(VAULT, raw), null, `应拒绝：${JSON.stringify(raw)}`)
  // 前缀相似但不在库内的目录不能被误放行
  assert.equal(safeNoteRel(VAULT, '../weave_vault_probe2/x.weave.json'), null)
  assert.ok(safeNoteRel(VAULT, 'x.weave.json'))
})

test('isSameOriginRequest：挡跨源、Origin:null、DNS rebinding Host，放行同源与非浏览器客户端', () => {
  const base = { headers: { host: 'localhost:5179' } }
  assert.equal(isSameOriginRequest({ ...base, headers: { ...base.headers, origin: 'http://localhost:5179' } }), true)
  assert.equal(isSameOriginRequest({ ...base, headers: { ...base.headers, origin: 'http://evil.example' } }), false)
  assert.equal(isSameOriginRequest({ ...base, headers: { ...base.headers, origin: 'null' } }), false)
  assert.equal(isSameOriginRequest({ ...base, headers: { ...base.headers, 'sec-fetch-site': 'cross-site' } }), false)
  assert.equal(isSameOriginRequest({ ...base, headers: { ...base.headers, 'sec-fetch-site': 'same-origin' } }), true)
  assert.equal(isSameOriginRequest({ ...base, headers: { ...base.headers, origin: 'http://evil.example:5179', host: 'evil.example:5179' } }), false)
  assert.equal(isSameOriginRequest(base), true) // curl 等无 Origin
  assert.equal(isSameOriginRequest({ headers: {} }), true)
  assert.equal(isLocalHost({ headers: { host: '[::1]:5179' } }), true)
  assert.equal(isSameOriginRequest({ headers: { host: 'evil.example:5179', origin: 'http://evil.example:5179' } }), false)
  assert.equal(isUnsafeMethod('POST'), true)
  assert.equal(isUnsafeMethod('GET'), false)
  assert.equal(isUnsafeMethod('HEAD'), false)
})

test('readBody：空体、坏 JSON、超限', async () => {
  const fakeReq = (chunks) => {
    const listeners = {}
    const req = {
      on(ev, fn) { (listeners[ev] ||= []).push(fn); return req },
      destroy() {},
    }
    queueMicrotask(() => {
      for (const c of chunks) for (const fn of listeners.data || []) fn(Buffer.from(c))
      for (const fn of listeners.end || []) fn()
    })
    return req
  }
  assert.deepEqual(await readBody(fakeReq([])), {})
  await assert.rejects(readBody(fakeReq(['{bad'])), /JSON 解析失败/)
  await assert.rejects(readBody(fakeReq(['1234567890']), { limit: 4 }), /请求体过大/)
  assert.deepEqual(await readBody(fakeReq(['{"a":1}']), { limit: 100 }), { a: 1 })
})

test('搜索：纯函数与临时库检索、缓存按 mtime+size 失效、坏 JSON 跳过', () => {
  assert.equal(stripHtml('<div>甲<br>乙</div><p>丙&amp;丁</p>'), '甲 乙 丙&丁')
  const doc = buildSearchDoc({
    name: '测试笔记',
    entities: [{ id: 'e1', name: '张三', aliases: ['老张'] }],
    boards: [{ id: 'b1', name: '线索板', summary: '概要', cards: [{ id: 'c1', kind: 'text', html: '<div>张三 去了码头</div>' }], links: [{ id: 'l1', label: '指向', from: 'c1', to: 'c1' }] }],
    story: { notes: [{ id: 'n1', kind: 'text', text: '故事便签' }], edgeCards: {}, links: [] },
  })
  assert.equal(scoreRecord({ type: 'card', title: '张三', text: '张三 去了码头' }, ['张三'], '张三') > 0, true)
  assert.equal(scoreRecord({ type: 'card', title: '张三', text: '张三 去了码头' }, ['李四'], '李四'), 0)
  assert.ok(makeSnippet('0123456789 abcdef', ['abcdef']).includes('abcdef'))
  assert.equal(doc.records.some((r) => r.type === 'link' && r.title === '指向'), true)

  fs.rmSync(VAULT, { recursive: true, force: true })
  fs.mkdirSync(path.join(VAULT, '子目录'), { recursive: true })
  fs.writeFileSync(path.join(VAULT, '子目录', '甲.weave.json'), JSON.stringify({ name: '甲', updatedAt: 1, boards: [{ id: 'b', name: '板', cards: [{ id: 'c', kind: 'text', html: '<p>关键线索出现</p>' }] }], entities: [] }), 'utf8')
  fs.writeFileSync(path.join(VAULT, '坏.weave.json'), '{not json', 'utf8')
  const { searchVault } = createSearch(VAULT)
  const r1 = searchVault('关键线索')
  assert.equal(r1.items.length, 1)
  assert.equal(r1.items[0].file, '子目录/甲.weave.json')
  assert.equal(searchVault('   ').items.length, 0)
  // 改内容后 mtime/size 变化 → 缓存失效
  fs.writeFileSync(path.join(VAULT, '子目录', '甲.weave.json'), JSON.stringify({ name: '甲', updatedAt: 2, boards: [{ id: 'b', name: '板', cards: [{ id: 'c', kind: 'text', html: '<p>新内容乙</p>' }] }], entities: [] }), 'utf8')
  assert.equal(searchVault('关键线索').items.length, 0)
  assert.equal(searchVault('新内容').items.length, 1)
  fs.rmSync(VAULT, { recursive: true, force: true })
})

test('快照：玩家版过滤剧透板与剧透卡，输出转义且无脚本外链', () => {
  const project = {
    version: 3,
    id: 'p1',
    name: '测试< & 笔记',
    rootId: 'root',
    entities: [{ id: 'e1', name: '真公爵', type: 'person' }, { id: 'e2', name: '码头', type: 'place' }],
    boards: [
      { id: 'root', name: '总览', cards: [{ id: 'r1', kind: 'text', x: 0, y: 0, w: 200, h: 100, html: '总览卡', entityId: 'e1' }], links: [] },
      { id: 'kp', name: 'KP 暗线', cards: [{ id: 'k1', kind: 'text', x: 0, y: 0, w: 200, h: 100, html: '内鬼是张三' }], links: [] },
      { id: 'pub', name: '公开线索', cards: [
        { id: 'c1', kind: 'text', x: 0, y: 0, w: 200, h: 100, html: '张三在码头<script>alert(1)</script>', entityId: 'e2' },
        { id: 'c2', kind: 'text', x: 300, y: 0, w: 200, h: 100, html: '现实身份其实是幕后（剧透）' },
      ], links: [{ id: 'l1', from: 'c1', to: 'c2', label: '指向', color: '#6ea8fe' }] },
    ],
    story: { positions: {}, notes: [], links: [], edgeCards: {}, layoutMode: 'network' },
    assets: {}, sources: [], documentIds: [], createdAt: 1, updatedAt: 2,
  }
  const scan = snapshot.scanProject(project, 'players')
  assert.equal(scan.boards.find((b) => b.id === 'kp').kept, false)
  assert.ok(scan.droppedCards.some((c) => c.title.includes('幕后') || c.reason === '命中剧透标记'))
  const { kept } = snapshot.filterBoardSet(project, 'players', null)
  const html = snapshot.buildHtml(project, kept, 'players')
  assert.ok(!html.includes('<script'))
  assert.ok(html.includes('alert(1)'))
  assert.ok(!/https?:\/\//.test(html))
  assert.ok(html.includes("default-src 'none'"))
  // 整份模式隐私机审能抓到 URL 与外链
  const leaky = JSON.parse(JSON.stringify(project))
  leaky.boards[2].cards[0].html = '看 http://example.com/a 和 C:/Users/x/secret.txt'
  const fullScan = snapshot.scanProject(leaky, 'full')
  assert.ok(fullScan.privacy.hits.some((h) => h.rule === '网络链接'))
  assert.ok(fullScan.privacy.hits.some((h) => h.rule === '本地路径泄露'))
})

function req(port, method, urlPath, { body, headers } = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : JSON.stringify(body)
    const r = http.request({ host: '127.0.0.1', port, method, path: urlPath, headers: { ...(data ? { 'Content-Type': 'application/json' } : {}), ...headers } }, (res) => {
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') }))
    })
    r.on('error', reject)
    if (data) r.write(data)
    r.end()
  })
}

test('HTTP 集成：同源写保护、CSP 头、路径穿越拒绝、保存/冲突/删除全流程', async () => {
  const port = 5300 + Math.floor(Math.random() * 500)
  fs.rmSync(VAULT, { recursive: true, force: true })
  fs.mkdirSync(path.join(VAULT, '主题'), { recursive: true })
  const child = spawn(process.execPath, [path.join(ROOT, 'launcher/server.cjs')], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), WEAVE_VAULT: VAULT, WEAVE_HEADLESS: '1', NO_OPEN: '1' },
    stdio: 'ignore',
  })
  try {
    let up = false
    for (let i = 0; i < 60 && !up; i++) {
      await new Promise((r) => setTimeout(r, 100))
      try { const r = await req(port, 'GET', '/api/library/info'); up = r.status === 200 } catch {}
    }
    assert.ok(up, '测试服务未能启动')

    const project = { version: 3, id: 'p_test', name: '集成测试', boards: [], story: { positions: {}, notes: [], links: [], edgeCards: {}, layoutMode: 'network' }, entities: [], assets: {}, sources: [], documentIds: [], createdAt: 1, updatedAt: 2 }
    const file = '主题/测试.weave.json'
    const origin = { Origin: `http://127.0.0.1:${port}` }

    // 跨源写请求被拒（OWASP CSRF）
    let r = await req(port, 'POST', '/api/library/save', { body: { file, project }, headers: { Origin: 'http://evil.example' } })
    assert.equal(r.status, 403)
    r = await req(port, 'POST', '/api/library/save', { body: { file, project }, headers: { 'Sec-Fetch-Site': 'cross-site' } })
    assert.equal(r.status, 403)
    r = await req(port, 'PUT', '/api/glossary', { body: { terms: [] }, headers: { Origin: 'null' } })
    assert.equal(r.status, 403)

    // 同源保存
    r = await req(port, 'POST', '/api/library/save', { body: { file, project }, headers: origin })
    assert.equal(r.status, 200, r.text)
    const rev = JSON.parse(r.text).revision
    // 修订号不符 → 409
    r = await req(port, 'POST', '/api/library/save', { body: { file, project, expectedRevision: 'stale' }, headers: origin })
    assert.equal(r.status, 409)
    // 路径穿越
    for (const bad of ['../../evil.weave.json', '主题/../evil.weave.json', 'C:/Windows/evil.weave.json', '.trash/a.weave.json', 'x.md']) {
      r = await req(port, 'POST', '/api/library/save', { body: { file: bad, project }, headers: origin })
      assert.equal(r.status, 400, `应拒绝 ${bad}`)
    }
    // 读回 + 搜索
    r = await req(port, 'GET', '/api/library/file?file=' + encodeURIComponent(file))
    assert.equal(r.status, 200)
    assert.equal(r.headers['x-weave-revision'], rev)
    r = await req(port, 'GET', '/api/library/search?q=' + encodeURIComponent('集成'))
    assert.equal(JSON.parse(r.text).items.length, 1)
    // 快照接口的路径校验也走 safeNoteRel
    r = await req(port, 'POST', '/api/snapshot/scan', { body: { file: '../x.weave.json', mode: 'players' }, headers: origin })
    assert.equal(r.status, 400)
    r = await req(port, 'POST', '/api/snapshot/scan', { body: { file, mode: 'players' }, headers: origin })
    assert.equal(r.status, 200)
    // 静态首页带 CSP / nosniff
    r = await req(port, 'GET', '/')
    assert.equal(r.status, 200)
    assert.equal(r.headers['content-security-policy'], APP_CSP)
    assert.equal(r.headers['x-content-type-options'], 'nosniff')
    // 带修订号删除
    r = await req(port, 'POST', '/api/library/delete', { body: { file, expectedRevision: rev }, headers: origin })
    assert.equal(r.status, 200)
    assert.equal(fs.existsSync(path.join(VAULT, file)), false)
  } finally {
    child.kill()
    await new Promise((r) => setTimeout(r, 150))
    fs.rmSync(VAULT, { recursive: true, force: true })
  }
})
