import { getNodesBounds, getViewportForBounds, type Node } from '@xyflow/react'
import { toPng } from 'html-to-image'
import type { Project } from '../types'

export function downloadText(filename: string, text: string, mime = 'text/plain') {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export function downloadDataUrl(filename: string, dataUrl: string) {
  const a = document.createElement('a')
  a.href = dataUrl
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
}

function stamp() {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`
}

export function exportProjectJson(project: Project) {
  downloadText(
    `${project.name || '织-画布'}-${stamp()}.json`,
    JSON.stringify(project, null, 2),
    'application/json',
  )
}

export async function exportCanvasPng(getNodes: () => Node[], name: string) {
  const nodes = getNodes()
  if (!nodes.length) throw new Error('empty canvas')

  const width = 1600
  const height = 1000
  const bounds = getNodesBounds(nodes)
  const viewport = getViewportForBounds(bounds, width, height, 0.2, 2, 0.08)
  const el = document.querySelector('.react-flow__viewport') as HTMLElement | null
  if (!el) throw new Error('canvas not ready')

  const dataUrl = await toPng(el, {
    backgroundColor: '#0f1319',
    width,
    height,
    pixelRatio: 2,
    style: {
      width: `${width}px`,
      height: `${height}px`,
      transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`,
    },
    filter: (node) => {
      const cls = (node as HTMLElement).className
      return !(typeof cls === 'string' && cls.includes('react-flow__panel'))
    },
  })
  downloadDataUrl(`${name || '织-画布'}-${stamp()}.png`, dataUrl)
}
