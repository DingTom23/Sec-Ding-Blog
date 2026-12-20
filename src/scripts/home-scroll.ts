/**
 * 首页往下滑，进入时间线。
 *
 * 在首页滚轮往下、手指往上划、按 ↓ / PageDown / 空格 / End，都进入时间线：
 * 首页的内容整体往上滑出去，时间线再从下面滑上来，连起来像把页面往下翻了一屏。
 * 星空画布不在页面层（.page）里，跨页保留，所以背景原地不动，只是亮度慢慢变到时间线那一档。
 * 点击进入的跃迁和飞散不受影响。
 * 脚本只执行一次（第一次进首页时），监听挂在 window / document 上，之后每次回到首页都有效。
 */
import { navigate } from 'astro:transitions/client'

const TARGET = '/timeline/'
/** 首页滑出去用的时间（毫秒），和 global.css 里的 page-leave 一致 */
const LEAVE_MS = 380
/** 时间线滑进来用的时间，和 page-enter 一致，结束后清掉动画用的类 */
const ENTER_MS = 650
/** 滚轮累计多少像素才算「往下滑」，免得触控板轻轻一碰就翻页 */
const WHEEL_THRESHOLD = 40
/** 手指往上划多远才算 */
const SWIPE_THRESHOLD = 50

const root = document.documentElement
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')

/** 一次翻页从首页滑出开始，到时间线滑进来结束 */
let sliding = false
let wheelSum = 0
let wheelTimer = 0
let touchStart: { x: number, y: number } | null = null

const isHome = () => document.querySelector('.page')?.getAttribute('data-page') === 'home'

/** 搜索面板和终端彩蛋开着时，滚轮和按键都是它们的 */
const modalOpen = () => !!document.querySelector('[data-seek]:not([hidden]), [data-term]:not([hidden])')

/** 屏幕很矮时首页可能能滚一点，先让它滚到底再翻页 */
const atBottom = () => window.scrollY + window.innerHeight >= root.scrollHeight - 2

function go() {
  if (sliding || !isHome() || modalOpen())
    return
  sliding = true

  if (reduce.matches) {
    navigate(TARGET)
    return
  }

  root.classList.add('slide-nav')
  document.querySelector('.page')?.classList.add('page--leave')
  window.setTimeout(() => navigate(TARGET), LEAVE_MS)
}

window.addEventListener('wheel', (event) => {
  if (!isHome() || event.ctrlKey)
    return
  if (event.deltaY <= 0 || !atBottom()) {
    wheelSum = 0
    return
  }
  // deltaMode 1 是按行滚（部分鼠标和 Firefox），换算成像素
  wheelSum += event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY
  window.clearTimeout(wheelTimer)
  wheelTimer = window.setTimeout(() => {
    wheelSum = 0
  }, 220)
  if (wheelSum >= WHEEL_THRESHOLD)
    go()
}, { passive: true })

window.addEventListener('touchstart', (event) => {
  // 在拖头像上的节日小物件时，手指往上走不算翻页
  const onFestive = (event.target as Element | null)?.closest?.('.festive')
  touchStart = isHome() && event.touches.length === 1 && !onFestive
    ? { x: event.touches[0].clientX, y: event.touches[0].clientY }
    : null
}, { passive: true })

window.addEventListener('touchend', (event) => {
  if (!touchStart || !isHome())
    return
  const touch = event.changedTouches[0]
  const up = touchStart.y - touch.clientY
  const side = Math.abs(touch.clientX - touchStart.x)
  touchStart = null
  if (up >= SWIPE_THRESHOLD && up > side * 1.5 && atBottom())
    go()
}, { passive: true })

document.addEventListener('keydown', (event) => {
  if (!isHome() || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey)
    return
  const target = event.target as Element | null
  if (target?.closest?.('input, textarea, select, [contenteditable]'))
    return
  const space = event.key === ' ' && !event.shiftKey
  // 空格落在按钮或别的链接上时是在按它，不抢
  if (space && target?.closest?.('button, a:not(.enter)'))
    return
  if (!space && !['ArrowDown', 'PageDown', 'End'].includes(event.key))
    return
  if (event.key !== 'End' && !atBottom())
    return
  event.preventDefault()
  go()
})

// 换好页面后（还在过渡里）给时间线加上滑入的动画
document.addEventListener('astro:after-swap', () => {
  if (!sliding)
    return
  if (reduce.matches) {
    sliding = false
    return
  }
  root.classList.add('slide-nav')
  const page = document.querySelector('.page')
  page?.classList.add('page--enter')
  window.setTimeout(() => {
    page?.classList.remove('page--enter')
    root.classList.remove('slide-nav')
    sliding = false
  }, ENTER_MS + 50)
})

// 在首页就先把时间线取回来，滑到底时直接换，不用等网络
document.addEventListener('astro:page-load', () => {
  wheelSum = 0
  if (!isHome() || document.querySelector(`link[rel="prefetch"][href="${TARGET}"]`))
    return
  const link = document.createElement('link')
  link.rel = 'prefetch'
  link.href = TARGET
  document.head.append(link)
})
