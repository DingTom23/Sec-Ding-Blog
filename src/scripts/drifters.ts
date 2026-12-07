/**
 * 首页飘着的五件小物：各自在一块地方慢悠悠地乱飘，绕开头像和简介。
 * 点页面进入时间线时，一起从头像处向四面飞散。
 * 这段脚本只执行一次，所以每次进入首页都要重新找元素、重新挂监听。
 */
import { navigate } from 'astro:transitions/client'

const TAU = Math.PI * 2
/** 飞散动画时长；白天等它飞出去一截再换页（夜里由星空跃迁负责换页） */
const SCATTER_MS = 900
const DAY_NAV_MS = 480

/** 每件物件的「地盘」：相对视口的位置，[宽屏, 窄屏] */
const HOMES: [[number, number], [number, number]][] = [
  [[0.1, 0.17], [0.2, 0.1]],
  [[0.9, 0.15], [0.82, 0.13]],
  [[0.07, 0.8], [0.14, 0.86]],
  [[0.93, 0.78], [0.86, 0.82]],
  [[0.74, 0.93], [0.5, 0.95]],
]

const easeIn = (t: number) => t * t * t

function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Drifter {
  el: HTMLElement
  hx: number
  hy: number
  /** 三组快慢不同的正弦叠起来，路线不重复 */
  w: number[]
  p: number[]
  spin: number
  spinW: number
  spinP: number
  x: number
  y: number
  /** 飞散方向 */
  dx: number
  dy: number
}

let session: AbortController | null = null
let raf = 0

function init() {
  session?.abort()
  session = null
  cancelAnimationFrame(raf)
  raf = 0

  const root = document.querySelector<HTMLElement>('.drifters')
  if (!root)
    return

  const { signal } = (session = new AbortController())
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
  const rand = mulberry32(7)
  const pick = (min: number, span: number) => min + rand() * span

  const items: Drifter[] = [...root.querySelectorAll<HTMLElement>('.drifter')].map(el => ({
    el,
    hx: 0,
    hy: 0,
    w: [TAU / pick(23, 9), TAU / pick(31, 11), TAU / pick(13, 5)],
    p: [pick(0, TAU), pick(0, TAU), pick(0, TAU), pick(0, TAU)],
    spin: pick(8, 10),
    spinW: TAU / pick(17, 9),
    spinP: pick(0, TAU),
    x: 0,
    y: 0,
    dx: 0,
    dy: 0,
  }))

  let vw = 0
  let vh = 0
  let narrow = false
  /** 头像和简介占的范围（含留白），物件不进去 */
  let keep = { left: 0, right: 0, top: 0, bottom: 0 }
  let t = 0
  let last = 0
  let scatterAt = 0

  function layout() {
    vw = window.innerWidth
    vh = window.innerHeight
    narrow = vw < 640
    items.forEach((d, i) => {
      const [hx, hy] = HOMES[i % HOMES.length][narrow ? 1 : 0]
      d.hx = hx * vw
      d.hy = hy * vh
    })
    const p = document.querySelector('.profile')?.getBoundingClientRect()
    if (p) {
      const pad = narrow ? 18 : 40
      keep = { left: p.left - pad, right: p.right + pad, top: p.top - pad, bottom: p.bottom + pad }
    }
  }

  function place(now: number) {
    const ax = narrow ? 0.07 * vw : 0.06 * vw
    const ay = narrow ? 0.035 * vh : 0.07 * vh
    const fly = scatterAt ? Math.min(1, (now - scatterAt) / SCATTER_MS) : 0
    const cx = (keep.left + keep.right) / 2
    const cy = (keep.top + keep.bottom) / 2

    for (const d of items) {
      let x = d.hx + ax * (0.6 * Math.sin(t * d.w[0] + d.p[0]) + 0.4 * Math.sin(t * d.w[2] + d.p[2]))
      let y = d.hy + ay * (0.6 * Math.sin(t * d.w[1] + d.p[1]) + 0.4 * Math.cos(t * d.w[2] * 0.7 + d.p[3]))

      // 漂进头像和简介的范围了：从最近的一边推出去
      if (x > keep.left && x < keep.right && y > keep.top && y < keep.bottom) {
        const out = [x - keep.left, keep.right - x, y - keep.top, keep.bottom - y]
        const side = out.indexOf(Math.min(...out))
        if (side === 0)
          x = keep.left
        else if (side === 1)
          x = keep.right
        else if (side === 2)
          y = keep.top
        else
          y = keep.bottom
      }

      if (!scatterAt) {
        const len = Math.hypot(x - cx, y - cy) || 1
        d.dx = (x - cx) / len
        d.dy = (y - cy) / len
      }

      const reach = easeIn(fly) * Math.max(vw, vh) * 1.1
      d.x = x + d.dx * reach
      d.y = y + d.dy * reach
      const turn = d.spin * Math.sin(t * d.spinW + d.spinP) + fly * 220 * Math.sign(d.dx || 1)
      d.el.style.transform = `translate3d(${d.x.toFixed(1)}px, ${d.y.toFixed(1)}px, 0) rotate(${turn.toFixed(1)}deg)`
      d.el.style.opacity = fly > 0 ? String(1 - fly * fly) : ''
    }
  }

  function tick(now: number) {
    raf = 0
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0
    last = now
    t += dt
    place(now)
    if (!scatterAt || now - scatterAt < SCATTER_MS)
      raf = requestAnimationFrame(tick)
  }

  function run() {
    if (!raf && !reduce.matches) {
      last = 0
      raf = requestAnimationFrame(tick)
    }
  }

  function still() {
    t = 0
    place(performance.now())
  }

  // 捕获阶段先看到点击：白天由这里拦下，等飞散一截再换页；
  // 夜里不拦，星空的跃迁照常接管换页，这里只负责飞散
  document.addEventListener('click', (event) => {
    const enter = (event.target as Element | null)?.closest?.<HTMLAnchorElement>('.enter')
    if (!enter || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return
    if (reduce.matches || scatterAt)
      return

    scatterAt = performance.now()
    run()
    if (!document.documentElement.classList.contains('dark')) {
      event.preventDefault()
      event.stopImmediatePropagation()
      window.setTimeout(() => navigate(enter.href), DAY_NAV_MS)
    }
  }, { signal, capture: true })

  let timer = 0
  window.addEventListener('resize', () => {
    window.clearTimeout(timer)
    timer = window.setTimeout(() => {
      layout()
      if (reduce.matches)
        still()
    }, 120)
  }, { signal })

  reduce.addEventListener('change', () => {
    if (reduce.matches) {
      cancelAnimationFrame(raf)
      raf = 0
      still()
    }
    else {
      run()
    }
  }, { signal })

  // 离开首页就停下
  document.addEventListener('astro:before-swap', () => {
    cancelAnimationFrame(raf)
    raf = 0
  }, { signal })

  layout()
  document.fonts?.ready.then(() => {
    if (!signal.aborted)
      layout()
  })
  if (reduce.matches)
    still()
  else
    run()
}

document.addEventListener('astro:page-load', init)
