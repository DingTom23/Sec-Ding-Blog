import { unified } from '@astrojs/markdown-remark'
import { defineConfig } from 'astro/config'
import rehypeKatex from 'rehype-katex'
import remarkMath from 'remark-math'
import remarkTerminal from './src/lib/remark-terminal.mjs'

/**
 * 文章里的原始 HTML 标签按纯文本显示（例如 vector<int>），不解析成元素。
 */
function rawHtmlAsText() {
  return (tree) => {
    const walk = (node) => {
      if (!Array.isArray(node.children))
        return
      node.children = node.children.map((child) => {
        if (child.type === 'html')
          return { type: 'text', value: child.value }
        walk(child)
        return child
      })
    }
    walk(tree)
  }
}

/**
 * 把表格包进一层容器，窄屏时可以横向滚动而不撑破正文。
 */
function wrapTables() {
  return (tree) => {
    const walk = (node) => {
      if (!Array.isArray(node.children))
        return
      node.children = node.children.map((child) => {
        if (child.type === 'element' && child.tagName === 'table') {
          return {
            type: 'element',
            tagName: 'div',
            properties: { className: ['table-wrap'] },
            children: [child],
          }
        }
        walk(child)
        return child
      })
    }
    walk(tree)
  }
}

/**
 * Fontsource 的字体（思源宋体、Newsreader、Instrument Sans、Maple Mono 等）按字符区间切成小文件，
 * 浏览器只下载用到的部分。样式里同时引用了 woff2 和旧版 woff，这里去掉 woff，产物体积和文件数减半。
 */
function woff2Only() {
  return {
    name: 'woff2-only',
    enforce: 'pre',
    transform(code, id) {
      if (!/@fontsource(?:-variable)?[\\/][^?]*\.css(?:\?.*)?$/.test(id))
        return
      return code.replace(/,\s*url\([^)]*\.woff\)\s*format\('woff'\)/g, '')
    },
  }
}

/**
 * 白天的代码配色：只有墨色、焦茶和淡墨三档，不带彩色。
 * 夜里仍用 Shiki 自带的深色主题。
 */
const sepiaInk = {
  name: 'sepia-ink',
  type: 'light',
  colors: {
    'editor.foreground': '#1b1a17',
    'editor.background': '#e9dab2',
  },
  tokenColors: [
    {
      scope: ['comment', 'punctuation.definition.comment'],
      settings: { foreground: '#7f7056', fontStyle: 'italic' },
    },
    {
      scope: [
        'keyword',
        'storage',
        'storage.type',
        'storage.modifier',
        'keyword.control',
        'keyword.operator',
        'entity.name.tag',
        'entity.name.type',
        'entity.name.class',
        'support.type',
        'support.class',
        'support.type.property-name',
        'meta.decorator',
        'punctuation.definition.keyword',
      ],
      settings: { foreground: '#4f3217' },
    },
    {
      scope: [
        'string',
        'constant.numeric',
        'constant.language',
        'constant.character',
        'constant.other',
        'entity.other.attribute-name',
        'variable.other.constant',
        'meta.attribute',
      ],
      settings: { foreground: '#6b4a22' },
    },
    {
      scope: ['invalid', 'invalid.illegal'],
      settings: { foreground: '#1b1a17', fontStyle: 'underline' },
    },
  ],
}

export default defineConfig({
  site: 'https://blog.dingtom.xyz',
  outDir: './dist',
  build: { format: 'directory' },
  vite: { plugins: [woff2Only()] },
  markdown: {
    // Astro 7 默认用 Sätteri，它的数学只输出 <code>，所以这里用 remark/rehype 管线来渲染公式。
    processor: unified({
      remarkPlugins: [rawHtmlAsText, remarkMath, remarkTerminal],
      rehypePlugins: [rehypeKatex, wrapTables],
    }),
    shikiConfig: {
      themes: { light: sepiaInk, dark: 'github-dark' },
      // 文章里用到的写法：大小写、别名；Mermaid 没有对应语法，保持纯文本
      langAlias: { C: 'c', assembly: 'asm', Mermaid: 'text' },
    },
  },
})
