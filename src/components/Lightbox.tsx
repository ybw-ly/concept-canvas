import { useEffect } from 'react'
import { useStore } from '../store'

export function Lightbox() {
  const assetId = useStore((s) => s.lightboxAssetId)
  const src = useStore((s) => (assetId ? s.project.assets[assetId] : undefined))
  const close = useStore((s) => s.openLightbox)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [close])

  if (!src) return null

  return (
    <div className="lightbox" onClick={() => close(null)}>
      <img src={src} alt="" onClick={(e) => e.stopPropagation()} />
      <button className="lightbox-close" onClick={() => close(null)}>
        ×
      </button>
    </div>
  )
}
