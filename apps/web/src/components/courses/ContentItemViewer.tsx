import { AlertTriangle, ExternalLink } from 'lucide-react'
import type { ContentItemDetail } from '@/lib/api'
import { Markdown } from '@/components/Markdown'
import EmbedFrame from './EmbedFrame'

function toYouTubeEmbed(url: string): string | null {
  const m = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/)
  return m ? `https://www.youtube.com/embed/${m[1]}` : null
}

function toVimeoEmbed(url: string): string | null {
  const m = url.match(/vimeo\.com\/(\d+)/)
  return m ? `https://player.vimeo.com/video/${m[1]}` : null
}

function isPdfUrl(url: string): boolean {
  return /\.pdf(\?|#|$)/i.test(url)
}

function toGoogleDriveEmbed(url: string): string | null {
  const m = url.match(/drive\.google\.com\/file\/d\/([\w-]+)/)
  return m ? `https://drive.google.com/file/d/${m[1]}/preview` : null
}

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

export default function ContentItemViewer({ item }: { item: ContentItemDetail }) {
  const url = item.url
  const embed = url ? (toYouTubeEmbed(url) ?? toVimeoEmbed(url)) : null
  const driveEmbed = url && !embed ? toGoogleDriveEmbed(url) : null
  const pdf = url && !embed ? item.contentType === 'pdf' || isPdfUrl(url) || !!driveEmbed : false
  const pdfSrc = pdf ? (driveEmbed ?? url) : null

  return (
    <div className="space-y-4">
      {embed && (
        <EmbedFrame
          src={embed}
          title={item.title}
          aspect="video"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      )}

      {pdfSrc && <EmbedFrame src={pdfSrc} title={item.title} aspect="tall" allowFullScreen />}

      {item.body && (
        <div className="prose prose-sm max-w-none dark:prose-invert">
          <Markdown>{item.body}</Markdown>
        </div>
      )}

      {url && !embed && !pdf && (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-cyan-600 hover:underline dark:text-cyan-300"
        >
          <ExternalLink className="h-4 w-4" />
          Open resource on {hostnameOf(url)}
        </a>
      )}

      {!url && item.s3Key && !item.body && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            A file is attached to this topic, but there&apos;s no preview available yet.
          </span>
        </div>
      )}

      {!url && !item.body && !item.s3Key && (
        <p className="text-sm text-slate-400 dark:text-slate-500">Nothing attached to this topic yet.</p>
      )}
    </div>
  )
}
