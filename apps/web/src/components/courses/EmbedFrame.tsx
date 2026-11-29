'use client'

import { useEffect, useRef, useState } from 'react'
import { Maximize2, Minimize2 } from 'lucide-react'

/**
 * An iframe embed (video or PDF) with a full-screen toggle. Fullscreens the
 * wrapping container, not the bare iframe, so the same code works for both
 * aspect modes below. YouTube/Vimeo already have their own fullscreen button
 * via `allowFullScreen`; this adds the same affordance for PDFs, which have
 * none of their own in a browser's built-in viewer.
 */
export default function EmbedFrame({
  src,
  title,
  aspect,
  allow,
  allowFullScreen,
}: {
  src: string
  title: string
  /** 'video' = 16:9 box. 'tall' = fixed-height reading pane (PDFs). */
  aspect: 'video' | 'tall'
  allow?: string
  allowFullScreen?: boolean
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [isFullscreen, setIsFullscreen] = useState(false)

  useEffect(() => {
    function onChange() {
      setIsFullscreen(document.fullscreenElement === containerRef.current)
    }
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  function toggleFullscreen() {
    if (document.fullscreenElement) {
      void document.exitFullscreen()
    } else {
      void containerRef.current?.requestFullscreen()
    }
  }

  return (
    <div
      ref={containerRef}
      className={`relative overflow-hidden rounded-lg border border-slate-200 dark:border-white/10 ${
        aspect === 'video' ? 'aspect-video bg-black' : 'bg-white dark:bg-navy'
      } ${isFullscreen ? 'aspect-auto h-full w-full rounded-none border-0' : ''}`}
      style={aspect === 'tall' && !isFullscreen ? { height: 520 } : undefined}
    >
      <iframe src={src} title={title} className="h-full w-full" allow={allow} allowFullScreen={allowFullScreen} />
      <button
        type="button"
        onClick={toggleFullscreen}
        title={isFullscreen ? 'Exit full screen' : 'Full screen'}
        className="absolute right-2 top-2 z-10 flex h-8 w-8 items-center justify-center rounded-lg bg-black/60 text-white backdrop-blur-sm transition-colors hover:bg-black/80"
      >
        {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
      </button>
    </div>
  )
}
