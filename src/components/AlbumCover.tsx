import { useState } from 'react'
import { fallbackGradient } from '../lib/format'

type AlbumCoverProps = {
  src: string | null
  alt: string
  /** Shown on the generated placeholder when there's no artwork. */
  title?: string
  loading?: 'lazy' | 'eager'
  className?: string
  round?: boolean
  onLoad?: () => void
}

/** Square cover art that fades in when loaded, with a recognisable placeholder when missing. */
function AlbumCover({ src, alt, title, loading = 'lazy', className, round = false, onLoad }: AlbumCoverProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null)
  const showImage = Boolean(src) && failedSrc !== src
  const label = title ?? alt

  return (
    <div className={`cover${className ? ` ${className}` : ''}`} style={round ? { borderRadius: '50%' } : undefined}>
      {showImage ? (
        <img
          src={src ?? undefined}
          alt={alt}
          loading={loading}
          decoding="async"
          draggable={false}
          className={loadedSrc === src ? 'is-loaded' : undefined}
          onLoad={() => {
            setLoadedSrc(src)
            onLoad?.()
          }}
          onError={() => {
            setFailedSrc(src)
            onLoad?.()
          }}
        />
      ) : (
        <div className="cover-fallback" style={{ background: fallbackGradient(label) }} role="img" aria-label={alt}>
          <span style={{ fontSize: 'clamp(11px, 14cqw, 26px)' }}>{label.slice(0, 40)}</span>
        </div>
      )}
    </div>
  )
}

export default AlbumCover
