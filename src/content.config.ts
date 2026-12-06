import { defineCollection } from 'astro:content'
import { glob } from 'astro/loaders'
import { z } from 'astro/zod'

/**
 * 文章就是 pages/posts 下的文件夹：pages/posts/<分类>/[子分类/]<文章>/index.md
 * 同步脚本 scripts/sync-notes.mjs 也写在这里，格式不变。
 */
const posts = defineCollection({
  loader: glob({
    pattern: '**/index.md',
    base: './pages/posts',
    // 默认生成的 id 在 Windows 上会被转成小写；这里按文件夹原样生成，
    // 保证 MazeSec、HackMyVM 这类大写目录的网址和现在一致。
    generateId: ({ entry }) => entry
      .replace(/\\/g, '/')
      .replace(/^index\.md$/, '')
      .replace(/\/index\.md$/, ''),
  }),
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    updated: z.coerce.date().optional(),
    categories: z.array(z.string()).default([]),
    tags: z.array(z.string()).default([]),
    draft: z.boolean().default(false),
  }).loose(),
})

export const collections = { posts }
