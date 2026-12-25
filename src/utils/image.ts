export interface PreparedImage {
  dataUrl: string
  width: number
  height: number
}

/**
 * 把任意图片文件压到最长边 1800px 以内再存 IndexedDB。
 * PNG 且体积不大时保留原格式（透明度），其余转 JPEG。
 */
export async function prepareImage(file: File): Promise<PreparedImage> {
  const bitmap = await createImageBitmap(file)
  const maxSide = 1800
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))

  const keepPng = file.type === 'image/png' && file.size < 1_600_000

  if (scale === 1 && keepPng) {
    const dataUrl = await fileToDataUrl(file)
    bitmap.close?.()
    return { dataUrl, width, height }
  }

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close?.()

  const dataUrl = keepPng
    ? canvas.toDataURL('image/png')
    : canvas.toDataURL('image/jpeg', 0.88)
  return { dataUrl, width, height }
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

/** 根据原图尺寸算出画布上合适的初始卡片尺寸 */
export function fitCardSize(width: number, height: number, max = 420) {
  const scale = Math.min(1, max / Math.max(width, height))
  return {
    w: Math.max(150, Math.round(width * scale)),
    h: Math.max(110, Math.round(height * scale)),
  }
}
