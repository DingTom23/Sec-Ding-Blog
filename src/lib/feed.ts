import { categoryLabel } from '../config'
import { SITE } from '../config'
import { getPosts } from './posts'

export interface FeedItem {
  title: string
  url: string
  published: Date
  updated: Date
  summary: string
  categories: string[]
}

const escapeXml = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')

/** 最近若干篇文章，供 atom.xml、feed.xml、feed.json 共用。 */
export async function getFeedItems(limit = 30): Promise<FeedItem[]> {
  const posts = await getPosts()
  return posts.slice(0, limit).map(post => ({
    title: post.title,
    url: new URL(post.url, SITE.url).href,
    published: post.date,
    updated: post.updated ?? post.date,
    summary: post.excerpt,
    categories: [categoryLabel(post.category), ...post.tags],
  }))
}

export { escapeXml }
