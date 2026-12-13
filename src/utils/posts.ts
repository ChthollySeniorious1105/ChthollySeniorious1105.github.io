import { getCollection, type CollectionEntry } from 'astro:content';

export type PostEntry = CollectionEntry<'posts'>;

export interface NormalizedPost {
  entry: PostEntry;
  slug: string;
  title: string;
  subtitle?: string;
  description: string;
  pubDate: Date;
  updatedDate?: Date;
  tags: string[];
  pinned: boolean;
  wordCount: number;
  readingMinutes: number;
  plainExcerpt: string;
}

/**
 * Strips Markdown syntax for word count and excerpt generation.
 */
export function stripMarkdown(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/[*_~>-]{1,3}/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Counts CJK characters plus Latin/numeric words for accurate Chinese+English reading time.
 */
export function countWords(markdown: string): number {
  const plain = stripMarkdown(markdown);
  const cjkMatches = plain.match(/[\u4E00-\u9FFF\u3400-\u4DBF\uF900-\uFAFF]/g) ?? [];
  const latinMatches = plain
    .replace(/[\u4E00-\u9FFF\u3400-\u4DBF\uF900-\uFAFF]/g, ' ')
    .match(/[A-Za-z0-9_]+/g) ?? [];
  return cjkMatches.length + latinMatches.length;
}

export function estimateReadingMinutes(wordCount: number): number {
  return Math.max(1, Math.ceil(wordCount / 360));
}

function extractFirstHeading(markdown: string): string | undefined {
  const match = markdown.match(/^#\s+(.+)$/m);
  return match ? match[1].trim() : undefined;
}

function makeExcerpt(markdown: string, maxLen = 140): string {
  const plain = stripMarkdown(markdown);
  if (plain.length <= maxLen) return plain;
  return `${plain.slice(0, maxLen).trimEnd()}…`;
}

export function normalizePost(entry: PostEntry): NormalizedPost {
  const body = entry.body ?? '';
  const slug = entry.id.replace(/\.md$/i, '');
  const title = entry.data.title?.trim() || extractFirstHeading(body) || slug;
  const pubDate = entry.data.pubDate ?? new Date();
  const wordCount = countWords(body);
  const readingMinutes = estimateReadingMinutes(wordCount);
  const plainExcerpt = makeExcerpt(body, 150);
  const description = entry.data.description?.trim() || plainExcerpt;

  return {
    entry,
    slug,
    title,
    subtitle: entry.data.subtitle?.trim(),
    description,
    pubDate,
    updatedDate: entry.data.updatedDate,
    tags: entry.data.tags ?? [],
    pinned: Boolean(entry.data.pinned),
    wordCount,
    readingMinutes,
    plainExcerpt,
  };
}

export async function getPublishedPosts(): Promise<NormalizedPost[]> {
  const entries = await getCollection('posts', ({ id, data }) => {
    const baseName = id.split('/').pop() ?? id;
    if (baseName.startsWith('_')) return false;
    if (data.draft) return false;
    return true;
  });

  return entries
    .map(normalizePost)
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.pubDate.getTime() - a.pubDate.getTime();
    });
}

const DISPLAY_TZ = 'Asia/Shanghai';

function getShanghaiParts(date: Date): { y: number; m: number; d: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: DISPLAY_TZ,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(date);

  const pick = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return { y: pick('year'), m: pick('month'), d: pick('day') };
}

export function formatDate(date: Date): string {
  const { y, m, d } = getShanghaiParts(date);
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function formatChineseDate(date: Date): string {
  const { y, m, d } = getShanghaiParts(date);
  return `${y} 年 ${m} 月 ${d} 日`;
}

export function getAllTags(posts: NormalizedPost[]): Array<{ name: string; count: number }> {
  const counts = new Map<string, number>();
  for (const post of posts) {
    for (const tag of post.tags) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-CN'));
}

export function groupPostsByYear(posts: NormalizedPost[]): Array<{ year: number; posts: NormalizedPost[] }> {
  const map = new Map<number, NormalizedPost[]>();
  for (const post of posts) {
    const year = getShanghaiParts(post.pubDate).y;
    const list = map.get(year) ?? [];
    list.push(post);
    map.set(year, list);
  }
  return [...map.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([year, list]) => ({ year, posts: list }));
}
