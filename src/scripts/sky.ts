/**
 * 星图。
 *
 * 整片天空围绕画面上方之外的一个极点缓慢旋转，每颗星有自己的闪烁节奏，
 * 亮星之间连着很淡的星座线。首页最亮，文章页压暗到不抢正文。
 * 只在深色模式下绘制；系统开了「减少动态效果」时只画一帧静止的星空。
 */

const TAU = Math.PI * 2
/** 天空转一圈的时间（秒） */
const PERIOD = 40 * 60
/** 极点的高度（相对画面高度，负数表示在画面上方之外） */
const POLE_Y = -0.45
/** 星光颜色：暖白、冷白、金、蓝 */
const TINTS = [
  [255, 246, 230],
  [226, 236, 255],
  [255, 224, 170],
  [198, 216, 255],
]
/** 各个页面的星光强度 */
const LEVELS: Record<string, number> = {
  home: 1,
  timeline: 0.8,
  article: 0.42,
  page: 0.42,
}
const SEED = 20251206

interface Star {
  /** 相对极点的坐标（未旋转） */
  x: number
  y: number
  r: number
  a: number
  /** 闪烁的幅度、角速度、相位 */
  amp: number
  f: number
  ph: number
  tint: number
  /** 0 暗星，1 中等，2 亮星，3 带星芒 */
  kind: number
}

const FILLS = TINTS.map(([r, g, b]) => `rgb(${r},${g},${b})`)
const rgba = ([r, g, b]: number[], alpha: number) => `rgba(${r},${g},${b},${alpha})`

const canvas = document.getElementById('sky') as HTMLCanvasElement | null
const ctx = canvas?.getContext('2d') ?? null

if (canvas && ctx) {
  const root = document.documentElement
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')

  let width = 0
  let height = 0
  let dpr = 1
  let stars: Star[] = []
  let edges: [number, number][] = []
  let angle = 0
  /** 当前强度与目标强度，切换页面或主题时渐变过去 */
  let intensity = 0
  let target = 0
  let animate = !reduce.matches
  let raf = 0
  let last = 0

  const sprites = TINTS.map(tint => [makeSprite(tint, false), makeSprite(tint, true)])

  /** 可复现的伪随机数，保证每次打开看到的是同一片星空 */
  function mulberry32(seed: number) {
    return () => {
      seed = (seed + 0x6D2B79F5) | 0
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }

  /** 亮星的光晕；有星芒的再加两道细长的十字光 */
  function makeSprite(tint: number[], flare: boolean): HTMLCanvasElement {
    const size = 128
    const c = size / 2
    const sprite = document.createElement('canvas')
    sprite.width = sprite.height = size
    const g = sprite.getContext('2d')!

    const glow = g.createRadialGradient(c, c, 0, c, c, c)
    glow.addColorStop(0, rgba(tint, 0.95))
    glow.addColorStop(0.06, rgba(tint, 0.6))
    glow.addColorStop(0.2, rgba(tint, 0.16))
    glow.addColorStop(0.5, rgba(tint, 0.04))
    glow.addColorStop(1, rgba(tint, 0))
    g.fillStyle = glow
    g.fillRect(0, 0, size, size)

    if (flare) {
      g.globalCompositeOperation = 'lighter'
      for (const horizontal of [true, false]) {
        for (const [thickness, alpha] of [[2.4, 0.12], [1.2, 0.26], [0.5, 0.5]]) {
          const ray = horizontal
            ? g.createLinearGradient(0, c, size, c)
            : g.createLinearGradient(c, 0, c, size)
          ray.addColorStop(0, rgba(tint, 0))
          ray.addColorStop(0.5, rgba(tint, alpha))
          ray.addColorStop(1, rgba(tint, 0))
          g.fillStyle = ray
          if (horizontal)
            g.fillRect(0, c - thickness / 2, size, thickness)
          else
            g.fillRect(c - thickness / 2, 0, thickness, size)
        }
      }
    }
    return sprite
  }

  function build() {
    const rand = mulberry32(SEED)
    /** 画面四个角里离极点最远的距离，再留一点余量 */
    const R = Math.hypot(width / 2, height * (1 - POLE_Y)) * 1.04
    const count = Math.round(Math.min(9000, Math.max(2600, (Math.PI * R * R) / 2 / 400)))

    const gauss = () => {
      const u = Math.max(rand(), Number.EPSILON)
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * rand())
    }

    stars = []
    for (let i = 0; i < count; i++) {
      // 约四成的暗星聚在一条环带上，看起来像银河
      const band = rand() < 0.38
      const dist = band
        ? Math.min(R, Math.max(0, (0.6 + 0.1 * gauss()) * R))
        : Math.sqrt(rand()) * R
      const theta = rand() * TAU

      const m = rand()
      let kind = 0
      let r = 0.35 + rand() * 0.45
      let a = 0.18 + rand() * 0.4
      if (m > 0.9965) {
        kind = 3
        r = 1.7 + rand() * 0.9
        a = 1
      }
      else if (m > 0.982) {
        kind = 2
        r = 1.1 + rand() * 0.7
        a = 0.85 + rand() * 0.15
      }
      else if (m > 0.9) {
        kind = 1
        r = 0.7 + rand() * 0.5
        a = 0.5 + rand() * 0.35
      }

      const tintRoll = rand()
      stars.push({
        x: Math.cos(theta) * dist,
        y: Math.sin(theta) * dist,
        r,
        a,
        amp: 0.1 + rand() * 0.3,
        f: 0.4 + rand() * 1.6,
        ph: rand() * TAU,
        tint: tintRoll < 0.55 ? 0 : tintRoll < 0.75 ? 1 : tintRoll < 0.87 ? 2 : 3,
        kind,
      })
    }

    buildEdges(R)
  }

  /** 把相邻的亮星串成一个个星座 */
  function buildEdges(R: number) {
    const bright = stars
      .map((star, index) => ({ star, index }))
      .filter(item => item.star.kind >= 2)
    const reach = R * 0.2
    const used = new Set<number>()
    edges = []

    for (let a = 0; a < bright.length; a++) {
      if (used.has(a))
        continue

      const near: { b: number, d: number }[] = []
      for (let b = 0; b < bright.length; b++) {
        if (b === a || used.has(b))
          continue
        const d = Math.hypot(bright[a].star.x - bright[b].star.x, bright[a].star.y - bright[b].star.y)
        if (d < reach)
          near.push({ b, d })
      }
      if (near.length === 0)
        continue
      near.sort((p, q) => p.d - q.d)

      const chain = [a, ...near.slice(0, 3).map(item => item.b)]
      for (let k = 0; k < chain.length - 1; k++) {
        const p = bright[chain[k]].star
        const q = bright[chain[k + 1]].star
        if (Math.hypot(p.x - q.x, p.y - q.y) > reach * 1.3)
          break
        edges.push([bright[chain[k]].index, bright[chain[k + 1]].index])
      }
      chain.forEach(index => used.add(index))
    }
  }

  function resize() {
    width = window.innerWidth
    height = window.innerHeight
    dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas!.width = Math.round(width * dpr)
    canvas!.height = Math.round(height * dpr)
    build()
    draw(last / 1000)
  }

  function draw(time: number) {
    ctx!.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx!.clearRect(0, 0, width, height)
    if (intensity <= 0)
      return

    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const px = width / 2
    const py = height * POLE_Y

    if (edges.length > 0) {
      ctx!.globalAlpha = 1
      ctx!.strokeStyle = rgba(TINTS[1], 0.13 * intensity)
      ctx!.lineWidth = 0.7
      ctx!.beginPath()
      for (const [a, b] of edges) {
        const p = stars[a]
        const q = stars[b]
        ctx!.moveTo(px + p.x * cos - p.y * sin, py + p.x * sin + p.y * cos)
        ctx!.lineTo(px + q.x * cos - q.y * sin, py + q.x * sin + q.y * cos)
      }
      ctx!.stroke()
    }

    for (const s of stars) {
      if (s.kind > 1)
        continue
      const x = px + s.x * cos - s.y * sin
      const y = py + s.x * sin + s.y * cos
      if (x < -2 || x > width + 2 || y < -2 || y > height + 2)
        continue
      const twinkle = animate ? 1 + s.amp * Math.sin(s.f * time + s.ph) : 1
      ctx!.globalAlpha = Math.min(1, s.a * twinkle * intensity)
      ctx!.fillStyle = FILLS[s.tint]
      ctx!.beginPath()
      ctx!.arc(x, y, s.r, 0, TAU)
      ctx!.fill()
    }

    for (const s of stars) {
      if (s.kind < 2)
        continue
      const x = px + s.x * cos - s.y * sin
      const y = py + s.x * sin + s.y * cos
      const size = s.r * (s.kind === 3 ? 30 : 18)
      if (x < -size || x > width + size || y < -size || y > height + size)
        continue
      const twinkle = animate ? 1 + s.amp * 0.6 * Math.sin(s.f * time + s.ph) : 1
      ctx!.globalAlpha = Math.min(1, s.a * twinkle * intensity)
      ctx!.drawImage(sprites[s.tint][s.kind === 3 ? 1 : 0], x - size / 2, y - size / 2, size, size)
      ctx!.fillStyle = FILLS[s.tint]
      ctx!.beginPath()
      ctx!.arc(x, y, s.r * 0.75, 0, TAU)
      ctx!.fill()
    }

    ctx!.globalAlpha = 1
  }

  function frame(now: number) {
    raf = 0
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0
    last = now

    if (animate && intensity > 0)
      angle = (angle + (TAU / PERIOD) * dt) % TAU

    intensity += (target - intensity) * Math.min(1, dt * 2.5)
    if (Math.abs(target - intensity) < 0.004)
      intensity = target

    draw(now / 1000)

    if ((animate && target > 0) || intensity !== target)
      raf = requestAnimationFrame(frame)
    else
      last = 0
  }

  /** 页面或明暗主题变了：调整星光强度，必要时启动动画 */
  function refresh() {
    const page = document.querySelector('.page')?.getAttribute('data-page') ?? 'page'
    const dark = root.classList.contains('dark')
    animate = !reduce.matches
    target = dark ? (LEVELS[page] ?? 0.42) : 0

    if (!animate) {
      intensity = target
      draw(0)
      return
    }
    // 浅色模式下星星已经淡出，不再空转
    if (target === 0 && intensity === 0) {
      last = 0
      return
    }
    if (!raf) {
      last = 0
      raf = requestAnimationFrame(frame)
    }
  }

  let resizeTimer = 0
  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer)
    resizeTimer = window.setTimeout(resize, 180)
  })
  document.addEventListener('astro:page-load', refresh)
  window.addEventListener('theme-change', refresh)
  reduce.addEventListener('change', refresh)

  resize()
  refresh()
}
