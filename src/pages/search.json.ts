import type { APIRoute } from 'astro'
import { categoryLabel } from '../config'
import { getPosts } from '../lib/posts'

/**
 * 站内搜索的索引：每篇文章的标题、分类、标签和正文纯文本。
 * 代码块里的命令和输出也保留（靶机笔记里常要搜 gobuster、suid 这类词），只去掉 Markdown 记号。
 * 搜索面板第一次打开时才去取它。
 */
function plain(body = ''): string {
  return body
    .replace(/^```.*$/gm, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/[*_`~|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export const GET: APIRoute = async () => {
  const posts = await getPosts()
  const index = posts.map(post => ({
    t: post.title,
    u: post.url,
    d: post.date.toISOString().slice(0, 10),
    c: [categoryLabel(post.category), ...post.group.slice(1)].join(' / '),
    g: post.tags,
    x: plain(post.entry.body),
  }))
  return new Response(JSON.stringify(index), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  })
}
