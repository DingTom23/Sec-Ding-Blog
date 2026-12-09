/**
 * 站内搜索。
 *
 * 按 /（输入框里除外）或 Ctrl/⌘+K，或点放大镜，弹出搜索面板。
 * 空格分开的几个词都要出现（标题、分类、标签或正文里都算）；
 * 标题里出现的排在前面，同分按新旧。结果里命中的字会被标出来，正文命中处截一小段给你看。
 * ↑↓ 选、回车打开、Esc 关。没输入时列出最近的几篇。
 */
import { navigate } from 'astro:transitions/client'

interface Entry {
  t: string
  u: string
  d: string
  c: string
  g: string[]
  x: string
}

interface Hit {
  entry: Entry
  score: number
  snippet: string
}

const LIMIT = 30
const RECENT = 6

let index: Entry[] | null = null
let loading: Promise<Entry[]> | null = null
let hits: Hit[] = []
let selected = 0
let lastFocus: HTMLElement | null = null

const els = () => ({
  root: document.querySelector<HTMLElement>('[data-seek]'),
  input: document.querySelector<HTMLInputElement>('[data-seek-input]'),
  list: document.querySelector<HTMLElement>('[data-seek-list]'),
  status: document.querySelector<HTMLElement>('[data-seek-status]'),
  star: document.querySelector<HTMLTemplateElement>('#seek-star'),
})

function load(): Promise<Entry[]> {
  if (index)
    return Promise.resolve(index)
  loading ??= fetch('/search.json')
    .then(response => response.json() as Promise<Entry[]>)
    .then((data) => {
      index = data
      return data
    })
    .catch((error) => {
      loading = null
      throw error
    })
  return loading
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function terms(query: string): string[] {
  return [...new Set(query.toLowerCase().split(/\s+/).filter(Boolean))]
}

/** 正文里第一个命中处前后各截一点 */
function snippet(text: string, words: string[]): string {
  const lower = text.toLowerCase()
  let at = -1
  for (const word of words) {
    const i = lower.indexOf(word)
    if (i >= 0 && (at < 0 || i < at))
      at = i
  }
  if (at < 0)
    return text.slice(0, 90) + (text.length > 90 ? '…' : '')
  const start = Math.max(0, at - 28)
  const end = Math.min(text.length, at + 72)
  return `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`
}

function search(query: string, data: Entry[]): Hit[] {
  const words = terms(query)
  if (words.length === 0)
    return data.slice(0, RECENT).map(entry => ({ entry, score: 0, snippet: '' }))

  const found: Hit[] = []
  for (const entry of data) {
    const title = entry.t.toLowerCase()
    const cat = entry.c.toLowerCase()
    const tags = entry.g.join(' ').toLowerCase()
    const text = entry.x.toLowerCase()
    let score = 0
    let all = true
    for (const word of words) {
      let s = 0
      if (title.includes(word))
        s += title.startsWith(word) ? 14 : 10
      if (tags.includes(word))
        s += 6
      if (cat.includes(word))
        s += 3
      if (text.includes(word)) {
        // 正文里出现得越多越靠前，但封顶，免得长文章总是压过标题命中
        let n = 0
        let i = text.indexOf(word)
        while (i >= 0 && n < 8) {
          n++
          i = text.indexOf(word, i + word.length)
        }
        s += 1 + n * 0.4
      }
      if (s === 0) {
        all = false
        break
      }
      score += s
    }
    if (all) {
      const inTitle = words.every(word => title.includes(word))
      found.push({ entry, score, snippet: inTitle ? '' : snippet(entry.x, words) })
    }
  }
  return found
    .sort((a, b) => b.score - a.score || b.entry.d.localeCompare(a.entry.d))
    .slice(0, LIMIT)
}

/** 把命中的字包进 <mark>；全程用文本节点，不拼 HTML */
function highlight(target: HTMLElement, text: string, words: string[]) {
  target.replaceChildren()
  if (words.length === 0) {
    target.textContent = text
    return
  }
  const pattern = new RegExp(`(${words.map(escapeRegExp).join('|')})`, 'gi')
  for (const part of text.split(pattern)) {
    if (!part)
      continue
    if (words.includes(part.toLowerCase())) {
      const mark = document.createElement('mark')
      mark.textContent = part
      target.appendChild(mark)
    }
    else {
      target.appendChild(document.createTextNode(part))
    }
  }
}

function render() {
  const { input, list, status, star } = els()
  if (!input || !list || !status || !index)
    return
  const query = input.value.trim()
  const words = terms(query)
  hits = search(query, index)
  selected = 0

  list.replaceChildren()
  hits.forEach((hit, i) => {
    const li = document.createElement('li')
    li.className = 'seek__item'
    li.id = `seek-item-${i}`
    li.setAttribute('role', 'option')
    const a = document.createElement('a')
    a.href = hit.entry.u
    a.className = 'seek__link'
    a.tabIndex = -1

    const mark = document.createElement('span')
    mark.className = 'seek__star'
    if (star)
      mark.appendChild(star.content.cloneNode(true))

    const body = document.createElement('span')
    body.className = 'seek__body'
    const title = document.createElement('span')
    title.className = 'seek__title'
    highlight(title, hit.entry.t, words)
    const meta = document.createElement('span')
    meta.className = 'seek__meta'
    meta.textContent = `${hit.entry.c} · ${hit.entry.d}`
    body.append(title, meta)
    if (hit.snippet) {
      const snip = document.createElement('span')
      snip.className = 'seek__snippet'
      highlight(snip, hit.snippet, words)
      body.appendChild(snip)
    }
    a.append(mark, body)
    a.addEventListener('mousemove', () => {
      if (selected !== i) {
        selected = i
        mark_()
      }
    })
    li.appendChild(a)
    list.appendChild(li)
  })

  if (!query)
    status.textContent = '最近的文章'
  else if (hits.length === 0)
    status.textContent = `没有找到「${query}」。换个词试试？`
  else
    status.textContent = `${hits.length >= LIMIT ? `${LIMIT}+` : hits.length} 篇`
  mark_()
}

/** 标出当前选中的那一条，并让它在列表里可见 */
function mark_() {
  const { list, input } = els()
  if (!list)
    return
  list.querySelectorAll('.seek__item').forEach((li, i) => {
    li.classList.toggle('is-selected', i === selected)
    li.setAttribute('aria-selected', String(i === selected))
  })
  const current = list.querySelector<HTMLElement>(`#seek-item-${selected}`)
  current?.scrollIntoView({ block: 'nearest' })
  if (input) {
    if (current)
      input.setAttribute('aria-activedescendant', current.id)
    else
      input.removeAttribute('aria-activedescendant')
  }
}

async function open() {
  const { root, input, status } = els()
  if (!root || !input)
    return
  lastFocus = document.activeElement as HTMLElement | null
  root.hidden = false
  requestAnimationFrame(() => root.classList.add('is-open'))
  input.focus()
  input.select()
  if (!index && status)
    status.textContent = '正在展开星表……'
  try {
    await load()
    render()
  }
  catch {
    if (status)
      status.textContent = '索引没能加载，稍后再试。'
  }
}

function close() {
  const { root } = els()
  if (!root || root.hidden)
    return
  root.classList.remove('is-open')
  window.setTimeout(() => {
    root.hidden = true
  }, 180)
  lastFocus?.focus?.()
}

function go(i: number) {
  const hit = hits[i]
  if (!hit)
    return
  close()
  navigate(hit.entry.u)
}

const isOpen = () => {
  const { root } = els()
  return !!root && !root.hidden
}

const typing = (el: EventTarget | null) => {
  const node = el as HTMLElement | null
  return !!node && (node.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(node.tagName))
}

document.addEventListener('keydown', (event) => {
  const k = event.key.toLowerCase()
  if ((k === 'k' && (event.ctrlKey || event.metaKey)) || (event.key === '/' && !typing(event.target) && !isOpen())) {
    // 终端开着时不抢它的按键
    if (document.querySelector('[data-term]:not([hidden])'))
      return
    event.preventDefault()
    if (isOpen())
      close()
    else
      open()
    return
  }
  if (!isOpen())
    return

  if (event.key === 'Escape') {
    event.preventDefault()
    close()
  }
  else if (event.key === 'ArrowDown') {
    event.preventDefault()
    if (hits.length) {
      selected = (selected + 1) % hits.length
      mark_()
    }
  }
  else if (event.key === 'ArrowUp') {
    event.preventDefault()
    if (hits.length) {
      selected = (selected - 1 + hits.length) % hits.length
      mark_()
    }
  }
  else if (event.key === 'Enter' && event.target === els().input) {
    event.preventDefault()
    go(selected)
  }
})

let timer = 0
document.addEventListener('input', (event) => {
  if (event.target !== els().input || !index)
    return
  window.clearTimeout(timer)
  timer = window.setTimeout(render, 60)
})

document.addEventListener('click', (event) => {
  const target = event.target as Element | null
  if (target?.closest?.('[data-search-open]')) {
    event.preventDefault()
    open()
    return
  }
  if (!isOpen())
    return
  const link = target?.closest?.<HTMLAnchorElement>('.seek__link')
  if (link) {
    event.preventDefault()
    const i = [...document.querySelectorAll('.seek__link')].indexOf(link)
    go(i)
    return
  }
  if (!target?.closest?.('.seek__panel'))
    close()
})

// 鼠标移到放大镜上就先去取索引，点开时多半已经到了
document.addEventListener('pointerover', (event) => {
  if ((event.target as Element | null)?.closest?.('[data-search-open]'))
    load().catch(() => {})
}, { passive: true })
