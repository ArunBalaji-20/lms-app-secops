export interface ExtractedLink {
  title: string;
  url: string;
}

export function deriveTitleFromUrl(url: string): string {
  try {
    const u = new URL(url);
    const segments = u.pathname.split('/').filter(Boolean);
    const last = segments[segments.length - 1];
    return last ? decodeURIComponent(last).replace(/[-_]/g, ' ') : u.hostname;
  } catch {
    return url;
  }
}

/** Finds markdown links, angle-bracket URLs, and bare URLs in text; dedupes by URL. */
export function extractLinks(text: string): ExtractedLink[] {
  const found: ExtractedLink[] = [];
  const seen = new Set<string>();

  const add = (rawUrl: string, title?: string) => {
    const url = rawUrl.replace(/[.,;:]+$/, '');
    if (seen.has(url)) return;
    seen.add(url);
    found.push({ url, title: (title ?? deriveTitleFromUrl(url)).trim() });
  };

  for (const m of text.matchAll(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g)) add(m[2], m[1]);
  for (const m of text.matchAll(/<(https?:\/\/[^>\s]+)>/g)) add(m[1]);
  for (const m of text.matchAll(/(https?:\/\/[^\s<>()[\]|]+)/g)) add(m[1]);

  return found;
}

export function resourceTypeForUrl(url: string): string {
  const lower = url.toLowerCase();
  if (lower.includes('youtube.com') || lower.includes('youtu.be')) return 'video';
  if (lower.includes('udemy.com')) return 'udemy_link';
  if (lower.includes('confluence')) return 'confluence_link';
  if (lower.includes('kodekloud.com')) return 'course';
  return 'doc_link';
}

export function sourceLabelForUrl(url: string): string | undefined {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return undefined;
  }
}
