import type { CollectionEntry } from 'astro:content'
import { getCollection } from 'astro:content'
import { CATEGORIES, categoryConfig, categoryLabel } from '../config'

type Entry = CollectionEntry<'posts'>

export interface Post {
  entry: Entry
  /** 分类之后的路径，例如 reverse/fallendoll/ascache */
  slug: string
  url: string
  title: string
  date: Date
  updated?: Date
  tags: string[]
  /** 一级分类（pages/posts 下的文件夹名） */
  category: string
  /** 从一级分类到文章之间的所有文件夹 */
  group: string[]
  /** 纯文本摘要，用于描述和订阅源 */
  excerpt: string
}

export interface TreeNode {
  id: string
  label: string
  count: number
  posts: Post[]
  children: TreeNode[]
  /** 是否包含当前文章（用于默认展开） */
  active: boolean
}

export async function getPosts(): Promise<Post[]> {
  const entries = await getCollection('posts', ({ data }) => !data.draft)
  return entries
    .map(toPost)
    .sort((a, b) => b.date.getTime() - a.date.getTime())
}

function toPost(entry: Entry): Post {
  const slug = entry.id.replace(/\/index$/, '')
  const group = slug.split('/').slice(0, -1)
  const { title, date, updated, tags } = entry.data
  return {
    entry,
    slug,
    url: `/posts/${slug}/`,
    // 标题末尾误带的 .md 后缀不显示
    title: title.replace(/\.md$/, ''),
    date,
    updated,
    tags,
    category: group[0],
    group,
    excerpt: plainExcerpt(entry.body),
  }
}

/** 把 Markdown 正文压成一段纯文字，开头截取。 */
function plainExcerpt(body = '', limit = 140): string {
  const text = body
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+.*$/gm, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[*_`>|#~-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return text.length > limit ? `${text.slice(0, limit)}…` : text
}

/** 同一分类里的上一篇和下一篇，按该分类的阅读顺序。 */
export function siblings(posts: Post[], post: Post): { prev?: Post, next?: Post } {
  const order = categoryConfig(post.category)?.order ?? 'desc'
  const list = posts
    .filter(item => item.category === post.category)
    .sort((a, b) => (order === 'asc'
      ? a.date.getTime() - b.date.getTime()
      : b.date.getTime() - a.date.getTime()))
  const index = list.findIndex(item => item.url === post.url)
  return { prev: list[index - 1], next: list[index + 1] }
}

/** 按文件夹层级生成侧边栏的树。 */
export function buildTree(posts: Post[], current?: string): TreeNode[] {
  const roots: TreeNode[] = []

  for (const post of posts) {
    let level = roots
    post.group.forEach((segment, depth) => {
      let node = level.find(item => item.id === segment)
      if (!node) {
        node = {
          id: segment,
          label: depth === 0 ? categoryLabel(segment) : segment,
          count: 0,
          posts: [],
          children: [],
          active: false,
        }
        level.push(node)
      }
      node.count++
      if (depth === post.group.length - 1)
        node.posts.push(post)
      level = node.children
    })
  }

  const sort = (nodes: TreeNode[]) => {
    nodes.sort((a, b) => rank(a.id) - rank(b.id) || a.id.localeCompare(b.id))
    for (const node of nodes) {
      const order = categoryConfig(node.id)?.order ?? 'desc'
      node.posts.sort((a, b) => (order === 'asc'
        ? a.date.getTime() - b.date.getTime()
        : b.date.getTime() - a.date.getTime()))
      sort(node.children)
      node.active = node.posts.some(post => post.url === current)
        || node.children.some(child => child.active)
    }
  }
  sort(roots)
  return roots
}

function rank(id: string): number {
  const index = CATEGORIES.findIndex(category => category.id === id)
  return index === -1 ? CATEGORIES.length : index
}

export function formatDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function groupByYear(posts: Post[]): [number, Post[]][] {
  const years = new Map<number, Post[]>()
  for (const post of posts) {
    const year = post.date.getFullYear()
    const list = years.get(year) ?? []
    list.push(post)
    years.set(year, list)
  }
  return [...years.entries()].sort((a, b) => b[0] - a[0])
}
