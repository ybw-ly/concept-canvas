// 打包 TS 测试（Rolldown）后交给 Node 官方测试器运行：零新增依赖
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'weave-tests-'))
const inputs = process.argv.slice(2).length
  ? process.argv.slice(2)
  : fs.readdirSync(path.join(ROOT, 'tests')).filter((f) => f.endsWith('.test.ts')).map((f) => `tests/${f}`)
const outFiles = []
try {
  for (const rel of inputs) {
    const base = path.basename(rel).replace(/\.ts$/, '.mjs')
    const out = path.join(outDir, base)
    execFileSync(process.execPath, [
      path.join(ROOT, 'node_modules', 'rolldown', 'bin', 'cli.mjs'),
      path.join(ROOT, rel),
      '-f', 'esm', '-o', out, '-p', 'node',
    ], { cwd: ROOT, stdio: 'pipe' })
    outFiles.push(out)
  }
  execFileSync(process.execPath, ['--test', ...outFiles], { cwd: ROOT, stdio: 'inherit' })
} catch (e) {
  if (e.stdout) process.stdout.write(String(e.stdout))
  if (e.stderr) process.stderr.write(String(e.stderr))
  process.exitCode = e.status || 1
} finally {
  fs.rmSync(outDir, { recursive: true, force: true })
}
