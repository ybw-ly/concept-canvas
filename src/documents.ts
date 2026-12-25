export interface ElectronicDocument {
  id: string
  title: string
  path: string
  type: 'pdf'
  addedAt: number
}

export async function listDocuments(): Promise<ElectronicDocument[]> {
  const res = await fetch('/api/documents')
  if (!res.ok) throw new Error(`电子书库读取失败（HTTP ${res.status}）`)
  const data = await res.json()
  return Array.isArray(data.documents) ? data.documents : []
}

export async function registerDocument(path: string, title: string): Promise<ElectronicDocument> {
  const res = await fetch('/api/documents', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path, title }),
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data?.error || `电子书注册失败（HTTP ${res.status}）`)
  return data.document as ElectronicDocument
}

export function documentFileUrl(id: string): string {
  return `/api/documents/file?id=${encodeURIComponent(id)}`
}
