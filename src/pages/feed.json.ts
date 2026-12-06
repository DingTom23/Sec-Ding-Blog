import type { APIRoute } from 'astro'
import { SITE } from '../config'
import { getFeedItems } from '../lib/feed'

export const GET: APIRoute = async () => {
  const items = await getFeedItems()

  const body = {
    version: 'https://jsonfeed.org/version/1.1',
    title: SITE.title,
    home_page_url: `${SITE.url}/`,
    feed_url: `${SITE.url}/feed.json`,
    description: SITE.description,
    language: 'zh-CN',
    authors: [{ name: SITE.author.name }],
    items: items.map(item => ({
      id: item.url,
      url: item.url,
      title: item.title,
      summary: item.summary,
      date_published: item.published.toISOString(),
      date_modified: item.updated.toISOString(),
      tags: item.categories,
    })),
  }

  return new Response(JSON.stringify(body, null, 2), {
    headers: { 'Content-Type': 'application/feed+json; charset=utf-8' },
  })
}
