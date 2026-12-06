import type { APIRoute } from 'astro'
import { SITE } from '../config'
import { escapeXml, getFeedItems } from '../lib/feed'

export const GET: APIRoute = async () => {
  const items = await getFeedItems()
  const updated = items[0]?.updated ?? new Date()

  const entries = items.map(item => `  <entry>
    <title>${escapeXml(item.title)}</title>
    <link href="${item.url}"/>
    <id>${item.url}</id>
    <published>${item.published.toISOString()}</published>
    <updated>${item.updated.toISOString()}</updated>
    <summary type="text">${escapeXml(item.summary)}</summary>
${item.categories.map(category => `    <category term="${escapeXml(category)}"/>`).join('\n')}
  </entry>`).join('\n')

  const body = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>${escapeXml(SITE.title)}</title>
  <subtitle>${escapeXml(SITE.description)}</subtitle>
  <link href="${SITE.url}/atom.xml" rel="self"/>
  <link href="${SITE.url}/"/>
  <id>${SITE.url}/</id>
  <updated>${updated.toISOString()}</updated>
  <author><name>${escapeXml(SITE.author.name)}</name></author>
${entries}
</feed>
`

  return new Response(body, {
    headers: { 'Content-Type': 'application/atom+xml; charset=utf-8' },
  })
}
