import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, extname, isAbsolute, join, posix, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import MarkdownIt from 'markdown-it'
import { parse, stringify } from 'yaml'

const blog = fileURLToPath(new URL('../', import.meta.url))
const markdown = new MarkdownIt({ html: true })
const courses = new Set(['计算机操作系统', '计算机组成原理'])
const reviewed = '发布稿'
const stateFile = 'publish-state.json'
const slugPattern = /^[a-z0-9]+(?:[-/][a-z0-9]+)*$/

function validPath(path) {
  return typeof path === 'string' && !isAbsolute(path) && !/[\\:\0]/.test(path)
    && path.split('/').every(part => part && part !== '.' && part !== '..' && !/[. ]$/.test(part))
}

function diskPath(path) {
  let result = blog
  for (const part of path.split('/')) {
    result = join(result, part)
    if (lstatSync(result, { throwIfNoEntry: false })?.isSymbolicLink())
      throw new Error('Blog 路径含有符号链接 ' + path)
  }
  return result
}

function gitAt(notes, args) {
  return execFileSync('git', args, { cwd: notes, maxBuffer: 32 * 1024 * 1024 })
}

function openNotes(notes, roots) {
  const revision = gitAt(notes, ['rev-parse', 'HEAD']).toString().trim()
  const records = gitAt(notes, ['ls-tree', '-r', '-z', revision, '--', ...roots]).toString('utf8')
  const blobs = new Map()
  for (const record of records.split('\0').filter(Boolean)) {
    const tab = record.indexOf('\t')
    const [mode, type, id] = record.slice(0, tab).split(' ')
    if (type === 'blob' && (mode === '100644' || mode === '100755'))
      blobs.set(record.slice(tab + 1), id)
  }
  return {
    revision,
    blobs,
    read(path) {
      if (!blobs.has(path))
        throw new Error('Sec-Notes 已提交版本中找不到 ' + path)
      return gitAt(notes, ['cat-file', 'blob', blobs.get(path)])
    },
    dates(path) {
      const dates = gitAt(notes, ['log', '--follow', '--format=%aI', revision, '--', path]).toString().trim().split('\n')
      return { date: dates.at(-1), updated: dates[0] }
    },
  }
}

function courseName(file) {
  const stem = posix.basename(file, '.md')
  const decimal = stem.match(/^第\s*(\d+)\s*课/)
  if (decimal)
    return 'lesson-' + String(Number(decimal[1])).padStart(2, '0')
  const chinese = stem.match(/^第([一二三四五六七八九]?十[一二三四五六七八九]?|[一二三四五六七八九])课/)
  if (chinese) {
    const [tens, units] = chinese[1].split('十')
    const digit = value => value ? '一二三四五六七八九'.indexOf(value) + 1 : 0
    const number = units === undefined ? digit(tens) : (digit(tens) || 1) * 10 + digit(units)
    if (number)
      return 'lesson-' + String(number).padStart(2, '0')
  }
  const appendix = stem.match(/^附录\s*([a-z0-9]+)(?=[^a-z0-9]|$)/i)
  if (appendix)
    return 'appendix-' + appendix[1].toLowerCase()
}

function discover(config, tree) {
  const entries = []
  for (const file of tree.blobs.keys()) {
    if (!validPath(file) || !file.toLowerCase().endsWith('.md'))
      continue
    const root = file.split('/')[0]
    if (root === reviewed) {
      if (!file.endsWith('/index.md'))
        continue
      entries.push({ file, slug: file.slice(reviewed.length + 1, -'/index.md'.length), reviewed: true })
      continue
    }
    const prefix = config.courses[root]
    if (prefix && !/^README\.md$/i.test(posix.basename(file))) {
      const name = courseName(file)
      if (!name) {
        console.log('略过未编号笔记 ' + file)
        continue
      }
      const slug = prefix + '/' + name
      if (!(config.reviewOnly || []).includes(slug))
        entries.push({ file, slug, category: root })
    }
  }
  const sorted = entries.sort((a, b) => a.slug.localeCompare(b.slug))
  for (const [i, entry] of sorted.entries()) {
    if (!slugPattern.test(entry.slug) || sorted.some((other, j) => j !== i
      && (other.slug === entry.slug || other.slug.startsWith(entry.slug + '/'))))
      throw new Error('博客路径无效、重复或嵌套 ' + entry.slug)
  }
  return sorted
}

function splitPost(source) {
  const raw = source.toString('utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
  const block = raw.match(/^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/)
  if (!block && raw.startsWith('---\n'))
    throw new Error('YAML front matter 缺少结束分隔符')
  if (!block)
    return { metadata: {}, body: raw }
  const metadata = parse(block[1])
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata))
    throw new Error('YAML front matter 必须是字段映射')
  return { metadata, body: raw.slice(block[0].length) }
}

function normalizeMath(body, tokens) {
  const lines = body.split('\n')
  const protectedLines = new Set()
  for (const token of tokens.filter(token => token.type === 'fence' || token.type === 'code_block')) {
    for (let i = token.map[0]; i < token.map[1]; i++)
      protectedLines.add(i)
  }
  let start = -1
  for (const [index, line] of lines.entries()) {
    if (protectedLines.has(index))
      start = -1
    else if (line.trim() === '\\[')
      start = index
    else if (line.trim() === '\\]' && start >= 0) {
      lines[start] = lines[start].replace('\\[', () => '$$')
      lines[index] = line.replace('\\]', () => '$$')
      start = -1
    }
  }
  return lines.join('\n')
}

function assetPath(url) {
  if (/^(https?:|data:|\/\/|#)/i.test(url))
    return
  const path = decodeURIComponent(url.split(/[?#]/, 1)[0]).replace(/^\.\//, '')
  if (!validPath(path) || !/\.(?:avif|gif|jpe?g|pdf|png|svg|webp)$/i.test(path))
    throw new Error('引用的本地附件路径或类型无效 ' + url)
  return path
}

function buildPost(tree, entry) {
  const { metadata, body } = splitPost(tree.read(entry.file))
  if (metadata.draft === true || metadata.publish === false)
    return null
  const heading = body.match(/^\s*# ([^\n]+)\n/)
  const title = metadata.title || heading?.[1].trim()
  const { date, updated } = metadata.date ? {} : tree.dates(entry.file)
  if (typeof title !== 'string' || !title.trim() || !Number.isFinite(Date.parse(metadata.date || date)))
    throw new Error('文章缺少有效标题或日期')
  const content = heading?.[1].trim() === title ? body.slice(heading[0].length) : body
  const tokens = markdown.parse(content, {})
  const assets = new Map()
  for (const token of tokens.flatMap(token => [token, ...(token.children || [])])) {
    if (token.type.startsWith('html_') && /<(?:img|audio|video|source)\b/i.test(token.content))
      throw new Error('请用 Markdown 引用图片和附件，脚本才能检查相对路径')
    const url = token.type === 'image' ? token.attrGet('src') : token.attrGet('href')
    if (!url || (token.type !== 'image' && !/\.(?:pdf|png|jpe?g|svg|webp)(?:[?#]|$)/i.test(url)))
      continue
    const path = assetPath(url)
    if (path)
      assets.set(path, tree.read(posix.dirname(entry.file) + '/' + path))
  }

  const frontmatter = { ...metadata, title, date: metadata.date || date }
  if (updated && updated !== date)
    frontmatter.updated ??= updated
  if (entry.category)
    frontmatter.categories ??= [entry.category]
  const rendered = '---\n' + stringify(frontmatter) + '---\n\n'
    + normalizeMath(content, tokens).replace(/^\n+/, '').trimEnd() + '\n'
  assets.set('index.md', Buffer.from(rendered))
  return assets
}

function readPost(slug) {
  const root = diskPath('pages/posts/' + slug)
  if (!lstatSync(root, { throwIfNoEntry: false }))
    return null
  const files = new Map()
  function walk(directory, prefix) {
    for (const item of readdirSync(directory, { withFileTypes: true })) {
      const relative = prefix + item.name
      const path = join(directory, item.name)
      if (item.isDirectory())
        walk(path, relative + '/')
      else if (item.isFile())
        files.set(relative, readFileSync(path))
      else
        throw new Error('已发布目录含有不支持的文件 ' + relative)
    }
  }
  walk(root, '')
  return files
}

function digest(files) {
  if (!files)
    return null
  const records = [...files.keys()].sort().map(path => {
    const raw = files.get(path)
    const bytes = path.endsWith('.md') ? raw.toString('utf8').replace(/\r\n/g, '\n') : raw
    return [path, createHash('sha256').update(bytes).digest('hex')]
  })
  return createHash('sha256').update(JSON.stringify(records)).digest('hex')
}

function mergeFiles(current, candidate) {
  const result = new Map(current || [])
  const names = new Map([...result.keys()].map(name => [name.toLowerCase(), name]))
  for (const [name, contents] of candidate) {
    const old = names.get(name.toLowerCase())
    if (old && old !== name)
      throw new Error('附件路径只在大小写上有区别 ' + old + ' 与 ' + name)
    names.set(name.toLowerCase(), name)
    result.set(name, contents)
  }
  return result
}

function atomicWrite(relative, contents) {
  const filename = diskPath(relative)
  mkdirSync(dirname(filename), { recursive: true })
  const temporary = filename + '.' + randomUUID() + '.tmp'
  writeFileSync(temporary, contents, { flag: 'wx' })
  try {
    renameSync(temporary, filename)
  }
  finally {
    if (lstatSync(temporary, { throwIfNoEntry: false }))
      unlinkSync(temporary)
  }
}

function main() {
  const { values } = parseArgs({ options: {
    check: { type: 'boolean' },
    apply: { type: 'boolean' },
    notes: { type: 'string' },
  } })
  if (values.check && values.apply)
    throw new Error('--check 和 --apply 只能使用一个')
  const config = parse(readFileSync(diskPath('publish.yml'), 'utf8'))
  for (const [root, prefix] of Object.entries(config.courses)) {
    if (!courses.has(root) || typeof prefix !== 'string' || !slugPattern.test(prefix))
      throw new Error('未配置的课程目录或无效前缀 ' + root)
  }
  const notes = values.notes ? resolve(values.notes) : resolve(blog, '../Sec-Notes')
  const lock = diskPath('temp/notes-sync.lock')
  if (values.apply) {
    mkdirSync(dirname(lock), { recursive: true })
    mkdirSync(lock)
  }
  try {
    const tree = openNotes(notes, [...Object.keys(config.courses), reviewed])
    const entries = discover(config, tree)
    const state = JSON.parse(readFileSync(diskPath(stateFile), 'utf8'))
    if (state.version !== 1)
      throw new Error('不支持的发布状态版本')
    const planned = []
    let invalid = false
    console.log('Sec-Notes ' + tree.revision.slice(0, 7) + (values.apply ? ' · 写入' : ' · 预览'))
    for (const entry of entries) {
      try {
        const candidate = buildPost(tree, entry)
        if (!candidate) {
          console.log('草稿 ' + entry.file)
          continue
        }
        const current = readPost(entry.slug)
        const output = digest(current)
        const input = digest(candidate)
        const before = state.posts[entry.slug]
        const next = digest(mergeFiles(current, candidate))
        if (before?.input === input && before.output === output) {
          console.log('无变化 ' + entry.slug)
          continue
        }
        const trackedOutput = before ? before.output === output : current === null
        if (!trackedOutput && next !== output)
          throw new Error('Blog 正文或附件与上次同步不同，请先核对博客差异')
        planned.push({ slug: entry.slug, candidate, input, output, next })
        console.log((current ? '更新 ' : '新增 ') + entry.slug + ' ← ' + entry.file)
      }
      catch (error) {
        invalid = true
        console.error('暂停 ' + entry.slug + ' · ' + error.message)
      }
    }
    const active = new Set(entries.map(entry => entry.slug))
    for (const slug of Object.keys(state.posts).filter(slug => !active.has(slug)))
      console.log('缺少来源，保留博客 ' + slug)
    if (invalid) {
      process.exitCode = 1
      return
    }
    if (!values.apply || planned.length === 0)
      return
    for (const post of planned) {
      if (digest(readPost(post.slug)) !== post.output)
        throw new Error('预览后博客发生变化 ' + post.slug)
      if (post.next !== post.output) {
        for (const [file, bytes] of post.candidate)
          atomicWrite('pages/posts/' + post.slug + '/' + file, bytes)
      }
      state.posts[post.slug] = { input: post.input, output: post.next }
      atomicWrite(stateFile, JSON.stringify(state, null, 2) + '\n')
    }
  }
  finally {
    if (values.apply)
      rmdirSync(lock)
  }
}

try {
  main()
}
catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
