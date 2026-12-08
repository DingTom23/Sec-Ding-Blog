/**
 * 终端彩蛋。
 *
 * 按 ` 键（输入框里除外），或者点首页的「where is my shell?」，弹出一个小终端。
 * 文章按分类文件夹摆成一棵目录树：ls / cd / pwd / tree 看目录，cat 打开文章。
 * 另有 whoami、neofetch、fortune，以及 sudo、rm -rf / 的玩笑回应。
 * 脚本只执行一次；元素每次用的时候重新找（换页后是新的一份）。
 */
import { navigate } from 'astro:transitions/client'

interface PostData {
  path: string[]
  title: string
  url: string
  date: string
  excerpt: string
}

interface Dir {
  name: string
  dirs: Map<string, Dir>
  posts: Map<string, PostData>
}

const USER = 'dingtom'
const HOST = 'blog'

const COMMANDS = ['help', 'ls', 'cd', 'pwd', 'cat', 'tree', 'clear', 'history', 'exit', 'whoami', 'neofetch', 'fortune', 'echo', 'date', 'sudo', 'rm']

const FORTUNES = [
  '每一个 shell 都曾是一行被忽略的输入。',
  '先信息收集，再谈运气。',
  '日志不会说谎，只是说得很小声。',
  '最难的提权，是从床上爬起来。',
  '读不懂的汇编，多看两遍就成了熟人。',
  '星星和端口一样：看起来很多，开着的没几颗。',
  '今天的 0day，是明天的笔记。',
  '如果一切都失败了，再看一遍 /etc/passwd。',
  'There is no place like 127.0.0.1.',
  'It works on my machine. — 每一台机器',
]

/** 一颗带芒的星；只用 ASCII，等宽字体里才对得齐 */
const NEOFETCH_ART = [
  '      *        ',
  '   .  |  .     ',
  ' ----( )----   ',
  '   \'  |  \'     ',
  '      *        ',
]

let data: { labels: Record<string, string>, posts: PostData[] } | null = null
let root: Dir | null = null
let cwd: string[] = []
const history: string[] = []
let historyAt = 0
let lastFocus: HTMLElement | null = null
let booted = false

function load() {
  if (data)
    return
  const raw = document.querySelector('[data-term-data]')?.textContent
  data = raw ? JSON.parse(raw) : { labels: {}, posts: [] }
  root = { name: '~', dirs: new Map(), posts: new Map() }
  for (const post of data!.posts) {
    let dir = root
    for (const part of post.path.slice(0, -1)) {
      let next = dir.dirs.get(part)
      if (!next) {
        next = { name: part, dirs: new Map(), posts: new Map() }
        dir.dirs.set(part, next)
      }
      dir = next
    }
    dir.posts.set(post.path[post.path.length - 1], post)
  }
}

const els = () => ({
  term: document.querySelector<HTMLElement>('[data-term]'),
  out: document.querySelector<HTMLElement>('[data-term-out]'),
  input: document.querySelector<HTMLInputElement>('[data-term-input]'),
  prompt: document.querySelector<HTMLElement>('[data-term-prompt]'),
  screen: document.querySelector<HTMLElement>('[data-term-screen]'),
})

/** 手机上提示符太长，只留最后一段路径（像 bash 的 \W） */
const promptText = () => window.innerWidth < 640
  ? `${USER}:${cwd[cwd.length - 1] ?? '~'}$`
  : `${USER}@${HOST}:${['~', ...cwd].join('/')}$`

/* ───────── 路径 ───────── */

/** 把参数解析成从 ~ 开始的路径段；不带参数就是当前目录；.. 越过根目录时停在根目录 */
function resolve(arg: string | undefined): string[] {
  if (!arg)
    return [...cwd]
  if (arg === '~')
    return []
  const parts = arg.startsWith('~/') ? arg.slice(2).split('/') : arg.startsWith('/') ? arg.slice(1).split('/') : [...cwd, ...arg.split('/')]
  const out: string[] = []
  for (const part of parts) {
    if (!part || part === '.')
      continue
    if (part === '..')
      out.pop()
    else
      out.push(part)
  }
  return out
}

function dirAt(path: string[]): Dir | null {
  let dir = root!
  for (const part of path) {
    const next = dir.dirs.get(part)
    if (!next)
      return null
    dir = next
  }
  return dir
}

function postAt(path: string[]): PostData | null {
  if (path.length === 0)
    return null
  return dirAt(path.slice(0, -1))?.posts.get(path[path.length - 1]) ?? null
}

function countPosts(dir: Dir): number {
  let n = dir.posts.size
  for (const sub of dir.dirs.values())
    n += countPosts(sub)
  return n
}

/* ───────── 输出 ───────── */

type Tone = 'dim' | 'accent' | 'err' | 'dir' | 'plain'

function print(text = '', tone: Tone = 'plain') {
  const { out, screen } = els()
  if (!out)
    return
  const line = document.createElement('div')
  line.className = `term__row term__row--${tone}`
  line.textContent = text
  out.appendChild(line)
  screen?.scrollTo({ top: screen.scrollHeight })
}

/** 一行里几段不同颜色的文字 */
function printParts(parts: [string, Tone][]) {
  const { out, screen } = els()
  if (!out)
    return
  const line = document.createElement('div')
  line.className = 'term__row'
  for (const [text, tone] of parts) {
    const span = document.createElement('span')
    span.className = `term__tone--${tone}`
    span.textContent = text
    line.appendChild(span)
  }
  out.appendChild(line)
  screen?.scrollTo({ top: screen.scrollHeight })
}

const sleep = (ms: number) => new Promise(resolve => window.setTimeout(resolve, ms))

/* ───────── 命令 ───────── */

function help() {
  const rows: [string, string][] = [
    ['ls [目录] [-l]', '列出文件夹和文章（-l 带日期和标题）'],
    ['cd <目录>', '进入文件夹，cd .. 返回上一层，cd ~ 回到根目录'],
    ['pwd', '显示当前位置'],
    ['tree', '整棵目录树和每个文件夹的文章数'],
    ['cat <文章>', '打开这篇文章'],
    ['history', '看看你刚才敲过什么'],
    ['clear', '清屏（也可以 Ctrl+L）'],
    ['exit', '关掉终端（也可以按 Esc 或 `）'],
  ]
  print('可用的命令：', 'dim')
  for (const [cmd, desc] of rows)
    printParts([[`  ${cmd.padEnd(16)}`, 'accent'], [desc, 'plain']])
  print('Tab 补全，↑↓ 翻历史。据说还藏着几个命令。', 'dim')
}

function ls(args: string[]) {
  const long = args.includes('-l') || args.includes('-la') || args.includes('-al')
  const target = args.find(arg => !arg.startsWith('-'))
  const path = resolve(target)
  const dir = dirAt(path)
  if (!dir) {
    if (postAt(path)) {
      print(path[path.length - 1])
      return
    }
    print(`ls: 无法访问 '${target}': 没有那个文件或目录`, 'err')
    return
  }
  const labels = data!.labels
  if (long) {
    for (const [name, sub] of dir.dirs) {
      const label = path.length === 0 && labels[name] ? `  ${labels[name]}` : ''
      printParts([['drwxr-xr-x  ', 'dim'], [`${String(countPosts(sub)).padStart(3)} 篇  `, 'dim'], [`${name}/`, 'dir'], [label, 'dim']])
    }
    const posts = [...dir.posts.entries()].sort((a, b) => b[1].date.localeCompare(a[1].date))
    for (const [name, post] of posts)
      printParts([['-rw-r--r--  ', 'dim'], [`${post.date}  `, 'dim'], [name, 'plain'], [`  ${post.title}`, 'dim']])
    if (dir.dirs.size === 0 && dir.posts.size === 0)
      print('（空的）', 'dim')
    return
  }
  const names: [string, Tone][] = [
    ...[...dir.dirs.keys()].map(name => [`${name}/`, 'dir'] as [string, Tone]),
    ...[...dir.posts.keys()].map(name => [name, 'plain'] as [string, Tone]),
  ]
  if (names.length === 0) {
    print('（空的）', 'dim')
    return
  }
  printParts(names.flatMap(([name, tone], i) => [[name, tone], [i < names.length - 1 ? '   ' : '', 'plain']] as [string, Tone][]))
}

function cd(args: string[]) {
  const path = args[0] ? resolve(args[0]) : []
  if (dirAt(path)) {
    cwd = path
    return
  }
  if (postAt(path)) {
    print(`cd: ${args[0]}: 不是目录（想看文章的话：cat ${args[0]}）`, 'err')
    return
  }
  print(`cd: ${args[0]}: 没有那个文件或目录`, 'err')
}

function tree() {
  const walk = (dir: Dir, indent: string) => {
    const subs = [...dir.dirs.values()]
    subs.forEach((sub, i) => {
      const lastOne = i === subs.length - 1
      printParts([[`${indent}${lastOne ? '└── ' : '├── '}`, 'dim'], [`${sub.name}/`, 'dir'], [`  ${countPosts(sub)}`, 'dim']])
      walk(sub, indent + (lastOne ? '    ' : '│   '))
    })
  }
  const here = dirAt(cwd)!
  print(['~', ...cwd].join('/'), 'dir')
  walk(here, '')
  print(`${countPosts(here)} 篇文章`, 'dim')
}

function cat(args: string[]) {
  if (!args[0]) {
    print('cat: 要打开哪一篇？先 ls 看看', 'err')
    return
  }
  const path = resolve(args[0])
  const post = postAt(path)
  if (!post) {
    if (dirAt(path))
      print(`cat: ${args[0]}: 是一个目录`, 'err')
    else
      print(`cat: ${args[0]}: 没有那个文件或目录`, 'err')
    return
  }
  printParts([[post.title, 'accent'], [`  ${post.date}`, 'dim']])
  if (post.excerpt)
    print(post.excerpt, 'dim')
  print('正在打开……', 'dim')
  window.setTimeout(() => {
    close()
    navigate(post.url)
  }, 700)
}

function whoami() {
  print(USER)
  print('一个还在找 shell 的人。', 'dim')
}

function neofetch() {
  const posts = data!.posts
  const first = posts.length ? posts[posts.length - 1].date : '—'
  const days = posts.length ? Math.floor((Date.now() - new Date(first).getTime()) / 86400000) : 0
  const dark = document.documentElement.classList.contains('dark')
  const info: [string, string][] = [
    ['', `${USER}@${HOST}`],
    ['', '─'.repeat(14)],
    ['OS', 'Astro + 一张羊皮纸'],
    ['Posts', `${posts.length} 篇`],
    ['Folders', `${root!.dirs.size} 个`],
    ['Uptime', `${days} 天（自 ${first}）`],
    ['Theme', dark ? '夜空 · 纸金' : '白天 · 墨色'],
    ['Shell', '还在找'],
  ]
  const rows = Math.max(NEOFETCH_ART.length, info.length)
  for (let i = 0; i < rows; i++) {
    const art = NEOFETCH_ART[i] ?? ' '.repeat(15)
    const [key, value] = info[i] ?? ['', '']
    printParts([[`${art}  `, 'accent'], [key ? `${key}: ` : '', 'accent'], [value, i === 0 ? 'accent' : 'plain']])
  }
}

function fortune() {
  print(FORTUNES[Math.floor(Math.random() * FORTUNES.length)])
}

async function rmRoot(input: HTMLInputElement) {
  input.disabled = true
  for (const dir of ['/bin', '/etc', '/home/dingtom', '/var/www/blog']) {
    print(`rm: 正在删除 '${dir}'……`, 'err')
    await sleep(380)
  }
  await sleep(300)
  print('开玩笑的。这里只是一张纸，删不掉。', 'dim')
  input.disabled = false
  input.focus()
}

async function run(line: string) {
  const input = els().input
  printParts([[`${promptText()} `, 'accent'], [line, 'plain']])
  const trimmed = line.trim()
  if (!trimmed)
    return
  history.push(trimmed)
  historyAt = history.length

  const [cmd, ...args] = trimmed.split(/\s+/)
  switch (cmd) {
    case 'help':
    case '?':
      help()
      break
    case 'ls':
    case 'll':
      ls(cmd === 'll' ? ['-l', ...args] : args)
      break
    case 'cd':
      cd(args)
      break
    case 'pwd':
      print(`/home/${USER}/${['blog', ...cwd].join('/')}`)
      break
    case 'tree':
      tree()
      break
    case 'cat':
    case 'less':
    case 'more':
    case 'vim':
    case 'open':
      cat(args)
      break
    case 'clear':
      clear()
      break
    case 'history':
      history.forEach((item, i) => print(`${String(i + 1).padStart(4)}  ${item}`, 'dim'))
      break
    case 'exit':
    case 'logout':
    case 'quit':
      close()
      break
    case 'whoami':
      whoami()
      break
    case 'neofetch':
      neofetch()
      break
    case 'fortune':
      fortune()
      break
    case 'echo':
      print(args.join(' '))
      break
    case 'date':
      print(new Date().toLocaleString('zh-CN', { hour12: false }))
      break
    case 'sudo':
      print(`[sudo] ${USER} 的密码：`, 'dim')
      print(`${USER} 不在 sudoers 文件中。此事将被报告。`, 'err')
      break
    case 'rm':
      if (args.includes('-rf') && (args.includes('/') || args.includes('/*')) && input)
        await rmRoot(input)
      else
        print('rm: 这里的文章是写给人看的，不删。', 'err')
      break
    default:
      print(`sh: 找不到命令：${cmd}（试试 help）`, 'err')
  }
}

function clear() {
  const { out } = els()
  out?.replaceChildren()
}

/* ───────── 补全 ───────── */

function complete(input: HTMLInputElement) {
  const value = input.value
  const parts = value.split(/\s+/)
  if (parts.length <= 1) {
    const matches = COMMANDS.filter(cmd => cmd.startsWith(parts[0]))
    if (matches.length === 1)
      input.value = `${matches[0]} `
    else if (matches.length > 1)
      print(matches.join('   '), 'dim')
    return
  }

  const word = parts[parts.length - 1]
  const slash = word.lastIndexOf('/')
  const base = slash >= 0 ? word.slice(0, slash + 1) : ''
  const stem = slash >= 0 ? word.slice(slash + 1) : word
  const dir = dirAt(resolve(base || '.'))
  if (!dir)
    return
  const options = [
    ...[...dir.dirs.keys()].map(name => `${name}/`),
    ...[...dir.posts.keys()],
  ].filter(name => name.toLowerCase().startsWith(stem.toLowerCase()))
  if (options.length === 1) {
    parts[parts.length - 1] = base + options[0]
    input.value = parts.join(' ') + (options[0].endsWith('/') ? '' : ' ')
  }
  else if (options.length > 1) {
    // 补到共同前缀，再列出候选
    let common = options[0]
    for (const option of options)
      while (!option.startsWith(common)) common = common.slice(0, -1)
    if (common.length > stem.length) {
      parts[parts.length - 1] = base + common
      input.value = parts.join(' ')
    }
    else {
      print(options.join('   '), 'dim')
    }
  }
}

/* ───────── 开关 ───────── */

function open() {
  const { term, input, prompt } = els()
  if (!term || !input || !prompt)
    return
  load()
  lastFocus = document.activeElement as HTMLElement | null
  term.hidden = false
  document.documentElement.classList.add('term-open')
  prompt.textContent = promptText()
  if (!booted) {
    booted = true
    print('欢迎。这里是 DingTom 的博客，换了一种方式打开。', 'dim')
    print('输入 help 看看能做什么。', 'dim')
    print()
  }
  requestAnimationFrame(() => term.classList.add('is-open'))
  input.focus()
}

function close() {
  const { term } = els()
  if (!term || term.hidden)
    return
  term.classList.remove('is-open')
  document.documentElement.classList.remove('term-open')
  window.setTimeout(() => {
    term.hidden = true
  }, 200)
  lastFocus?.focus?.()
}

const isOpen = () => {
  const { term } = els()
  return !!term && !term.hidden
}

const typing = (el: EventTarget | null) => {
  const node = el as HTMLElement | null
  return !!node && (node.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(node.tagName))
}

document.addEventListener('keydown', (event) => {
  const { input } = els()

  if (event.key === '`' && !event.ctrlKey && !event.metaKey && !event.altKey) {
    if (isOpen()) {
      event.preventDefault()
      close()
      return
    }
    if (!typing(event.target)) {
      event.preventDefault()
      open()
    }
    return
  }

  if (!isOpen() || !input)
    return

  if (event.key === 'Escape') {
    event.preventDefault()
    close()
    return
  }
  if (event.target !== input)
    return

  if (event.key === 'Enter') {
    event.preventDefault()
    const line = input.value
    input.value = ''
    run(line).then(() => {
      const { prompt } = els()
      if (prompt)
        prompt.textContent = promptText()
    })
  }
  else if (event.key === 'Tab') {
    event.preventDefault()
    complete(input)
  }
  else if (event.key === 'ArrowUp') {
    event.preventDefault()
    if (historyAt > 0) {
      historyAt--
      input.value = history[historyAt]
    }
  }
  else if (event.key === 'ArrowDown') {
    event.preventDefault()
    if (historyAt < history.length - 1) {
      historyAt++
      input.value = history[historyAt]
    }
    else {
      historyAt = history.length
      input.value = ''
    }
  }
  else if (event.key === 'l' && event.ctrlKey) {
    event.preventDefault()
    clear()
  }
  else if (event.key === 'c' && event.ctrlKey) {
    // 没选中文字时，Ctrl+C 像真终端一样放弃这一行
    if (input.selectionStart === input.selectionEnd) {
      event.preventDefault()
      printParts([[`${promptText()} `, 'accent'], [`${input.value}^C`, 'plain']])
      input.value = ''
    }
  }
})

document.addEventListener('click', (event) => {
  const target = event.target as Element | null
  if (target?.closest?.('[data-term-open]')) {
    event.preventDefault()
    open()
    return
  }
  if (!isOpen())
    return
  if (target?.closest?.('[data-term-close]')) {
    close()
    return
  }
  // 点终端外面关掉；点里面的空白处，焦点回到输入行
  if (!target?.closest?.('.term__panel')) {
    close()
    return
  }
  if (!target.closest('a') && !window.getSelection()?.toString())
    els().input?.focus()
})

// 换页前收起来，免得新页面上留着一个打开的终端
document.addEventListener('astro:before-swap', () => {
  document.documentElement.classList.remove('term-open')
})
