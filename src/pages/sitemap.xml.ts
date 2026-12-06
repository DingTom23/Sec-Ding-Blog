import type { APIRoute } from 'astro'
import { SITE } from '../config'
import { getPosts } from '../lib/posts'

export const GET: APIRoute = async () => {
  const posts = await getPosts()
  const latest = posts[0]?.date

  const entries = [
    { path: '/', date: latest },
    { path: '/timeline/', date: latest },
    ...posts.map(post => ({ path: post.url, date: post.updated ?? post.date })),
  ].map(({ path, date }) => `  <url>
    <loc>${SITE.url}${path}</loc>${date ? `\n    <lastmod>${date.toISOString()}</lastmod>` : ''}
  </url>`).join('\n')

  const body = `<?xml version="1.0" encoding="utf-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries}
</urlset>
`

  return new Response(body, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  })
}
