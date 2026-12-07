/**
 * 星图。
 *
 * 整片天空围绕画面上方之外的一个极点缓慢旋转，每颗星有自己的闪烁节奏，
 * 亮星之间连着会呼吸的星座线；首页有一次性的星图浮现开场与点击跃迁，
 * 首页和时间线会偶尔划过流星。
 * 白天在同一片位置画成铜版雕刻风格的墨线星图，随日夜切换与真星空无缝对应；
 * 系统开了「减少动态效果」时只画一帧静止的星空或星图。
 */
import { navigate } from 'astro:transitions/client'

const TAU = Math.PI * 2
/** 天空转一圈的时间（秒） */
const PERIOD = 40 * 60
/** 极点的高度（相对画面高度，负数表示在画面上方之外） */
const POLE_Y = -0.45
/** 固定星数，避免 resize 时重新随机导致星空跳变 */
const STAR_COUNT = 5200
/** 暗星离屏画布的最大像素边长（约 16MB；暗星是亚像素，2048 足够） */
const MAX_LAYER_SIZE = 2048
/** 开场动画总时长（秒） */
const INTRO_DURATION = 2.6
const INTRO_KEY = 'sky-intro'
/** 跃迁总时长与触发跳转的时机（毫秒） */
const WARP_TOTAL_MS = 900
const WARP_HALF_MS = 450
const WARP_NAV_MS = 360

/** 星光颜色：暖白、冷白、金、蓝 */
const TINTS = [
  [255, 246, 230],
  [226, 236, 255],
  [255, 224, 170],
  [198, 216, 255],
]
/** 白天铜版星图颜色与页面显隐强度 */
const INK = [27, 26, 23]
const PAPER = [233, 218, 178]
const INK_LEVELS: Record<string, number> = {
  home: 0.85,
  timeline: 0.3,
  article: 0,
  page: 0,
}
const CHART_FONT = "'Noto Serif SC', serif"
/** 各个页面的星光强度 */
const LEVELS: Record<string, number> = {
  home: 1,
  timeline: 0.8,
  article: 0.42,
  page: 0.42,
}
const SEED = 20251206

interface Star {
  /** 归一化后的极点相对坐标（相对最大半径 R） */
  nx: number
  ny: number
  /** 当前视口尺寸下的极点相对坐标 */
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
  /** 是否放进逐帧闪烁列表（约 15% 的暗星） */
  twinkler: boolean
  /** 开场动画中的延迟与淡入时长（秒） */
  delay: number
  fade: number
}

interface Edge {
  a: number
  b: number
  /** 开场连线延迟与时长（秒） */
  delay: number
  span: number
}

interface Constellation {
  phase: number
  edges: Edge[]
}

interface Meteor {
  x: number
  y: number
  vx: number
  vy: number
  speed: number
  tail: number
  t: number
  life: number
  bolide: boolean
}

const FILLS = TINTS.map(([r, g, b]) => `rgb(${r},${g},${b})`)
const rgba = ([r, g, b]: number[], alpha: number) => `rgba(${r},${g},${b},${alpha})`
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3
const easeInQuad = (t: number) => t * t

const canvas = document.getElementById('sky') as HTMLCanvasElement | null
const ctx = canvas?.getContext('2d') ?? null

if (canvas && ctx) {
  const root = document.documentElement
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')

  let width = 0
  let height = 0
  let dpr = 1
  let skyRadius = 0
  let stars: Star[] = []
  let twinklers: Star[] = []
  let activeStars: Star[] = []
  let chains: Constellation[] = []
  let meteors: Meteor[] = []
  let angle = 0
  /** 当前页面与星光/墨线目标强度，切换页面或主题时渐变过去 */
  let currentPage = 'page'
  let intensity = 0
  let target = 0
  let ink = 0
  let inkTarget = 0
  let animate = !reduce.matches
  let raf = 0
  let last = 0
  let lastDraw = 0

  /** 离屏缓存不闪烁的暗星，每帧旋转贴一次 */
  let deepLayer: HTMLCanvasElement | null = null

  /** 开场、流星、跃迁状态 */
  let introStart = 0
  let introDone = false
  let nextMeteorAt = 0
  let warpStart = 0
  let warpNavTimer = 0

  try {
    introDone = sessionStorage.getItem(INTRO_KEY) === '1'
  }
  catch {
    introDone = false
  }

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

  /** 仅生成一次归一化的整片星空，resize 时不重洗 */
  function build() {
    if (stars.length > 0)
      return

    const rand = mulberry32(SEED)
    const gauss = () => {
      const u = Math.max(rand(), Number.EPSILON)
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * rand())
    }

    stars = []
    twinklers = []
    activeStars = []

    for (let i = 0; i < STAR_COUNT; i++) {
      // 约四成的暗星聚在一条环带上，看起来像银河
      const band = rand() < 0.38
      const normDist = band
        ? Math.min(1, Math.max(0, 0.6 + 0.1 * gauss()))
        : Math.sqrt(rand())
      const theta = rand() * TAU

      const m = rand()
      let kind = 0
      let r = 0.35 + rand() * 0.45
      let a = 0.18 + rand() * 0.4
      let delay = 0.6 + rand() * 1.2
      let fade = 0.45

      if (m > 0.9965) {
        kind = 3
        r = 1.7 + rand() * 0.9
        a = 1
        delay = rand() * 0.4
        fade = 0.45
      }
      else if (m > 0.982) {
        kind = 2
        r = 1.1 + rand() * 0.7
        a = 0.85 + rand() * 0.15
        delay = 0.2 + rand() * 0.6
        fade = 0.5
      }
      else if (m > 0.9) {
        kind = 1
        r = 0.7 + rand() * 0.5
        a = 0.5 + rand() * 0.35
        delay = 0.5 + rand() * 1.1
        fade = 0.55
      }

      const tintRoll = rand()
      const twinkler = kind === 0 && rand() < 0.15
      const star: Star = {
        nx: Math.cos(theta) * normDist,
        ny: Math.sin(theta) * normDist,
        x: 0,
        y: 0,
        r,
        a,
        amp: 0.1 + rand() * 0.3,
        f: 0.4 + rand() * 1.6,
        ph: rand() * TAU,
        tint: tintRoll < 0.55 ? 0 : tintRoll < 0.75 ? 1 : tintRoll < 0.87 ? 2 : 3,
        kind,
        twinkler,
        delay,
        fade,
      }
      stars.push(star)
      if (twinkler)
        twinklers.push(star)
      else if (kind >= 1)
        activeStars.push(star)
    }

    buildEdges(rand)
  }

  /** 把相邻的亮星串成一个个星座，按组记录相位实现呼吸起伏 */
  function buildEdges(rand: () => number) {
    const bright = stars
      .map((star, index) => ({ star, index }))
      .filter(item => item.star.kind >= 2)
    const reach = 0.2
    const used = new Set<number>()
    const rawChains: { phase: number, pairs: [number, number][] }[] = []
    let totalEdges = 0

    for (let a = 0; a < bright.length; a++) {
      if (used.has(a))
        continue

      const near: { b: number, d: number }[] = []
      for (let b = 0; b < bright.length; b++) {
        if (b === a || used.has(b))
          continue
        const d = Math.hypot(bright[a].star.nx - bright[b].star.nx, bright[a].star.ny - bright[b].star.ny)
        if (d < reach)
          near.push({ b, d })
      }
      if (near.length === 0)
        continue
      near.sort((p, q) => p.d - q.d)

      const chain = [a, ...near.slice(0, 3).map(item => item.b)]
      const pairs: [number, number][] = []
      for (let k = 0; k < chain.length - 1; k++) {
        const p = bright[chain[k]].star
        const q = bright[chain[k + 1]].star
        if (Math.hypot(p.nx - q.nx, p.ny - q.ny) > reach * 1.3)
          break
        pairs.push([bright[chain[k]].index, bright[chain[k + 1]].index])
        totalEdges++
      }
      if (pairs.length > 0)
        rawChains.push({ phase: rand() * TAU, pairs })
      chain.forEach(index => used.add(index))
    }

    // 开场连线在 1.2s–2.6s 逐条画完
    let edgeOrder = 0
    chains = rawChains.map(group => ({
      phase: group.phase,
      edges: group.pairs.map(([a, b]) => {
        const t = totalEdges > 1 ? edgeOrder / (totalEdges - 1) : 0
        edgeOrder++
        return {
          a,
          b,
          delay: 1.2 + t * 1.0,
          span: 0.4,
        }
      }),
    }))
  }

  /** 将大部分暗星预渲染到离屏正方形画布，边长 2R、最大 4096 像素 */
  function rebuildDeepLayer() {
    if (skyRadius <= 0)
      return
    const rawSide = 2 * skyRadius
    const side = Math.min(MAX_LAYER_SIZE, Math.max(1, Math.round(rawSide * dpr)))
    const scale = side / rawSide

    if (!deepLayer)
      deepLayer = document.createElement('canvas')
    deepLayer.width = side
    deepLayer.height = side

    const g = deepLayer.getContext('2d')!
    g.setTransform(scale, 0, 0, scale, side / 2, side / 2)
    g.clearRect(-skyRadius, -skyRadius, rawSide, rawSide)

    for (const s of stars) {
      if (s.kind !== 0 || s.twinkler)
        continue
      g.globalAlpha = s.a
      g.fillStyle = FILLS[s.tint]
      g.beginPath()
      g.arc(s.x, s.y, s.r, 0, TAU)
      g.fill()
    }
    g.globalAlpha = 1
  }

  function resize() {
    width = window.innerWidth
    height = window.innerHeight
    dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas!.width = Math.round(width * dpr)
    canvas!.height = Math.round(height * dpr)

    build()
    /** 画面四个角里离极点最远的距离，再留一点余量 */
    skyRadius = Math.hypot(width / 2, height * (1 - POLE_Y)) * 1.04
    for (const s of stars) {
      s.x = s.nx * skyRadius
      s.y = s.ny * skyRadius
    }
    rebuildDeepLayer()
    draw(performance.now())
  }

  function canSpawnMeteors() {
    return animate && target > 0 && (currentPage === 'home' || currentPage === 'timeline')
  }

  function scheduleMeteor(now: number, minDelay: number, maxDelay: number) {
    nextMeteorAt = now + (minDelay + Math.random() * (maxDelay - minDelay)) * 1000
  }

  function spawnMeteor() {
    if (meteors.length >= 2 || width <= 0 || height <= 0)
      return
    const bolide = Math.random() < 0.12
    const goRight = Math.random() < 0.5
    const deg = 20 + Math.random() * 30
    const rad = (deg * Math.PI) / 180
    const speed = (bolide ? 820 : 600) + Math.random() * (bolide ? 380 : 500)
    const dirX = (goRight ? 1 : -1) * Math.cos(rad)
    const dirY = Math.sin(rad)

    meteors.push({
      x: (0.1 + Math.random() * 0.8) * width,
      y: (0.04 + Math.random() * 0.36) * height,
      vx: dirX * speed,
      vy: dirY * speed,
      speed,
      tail: bolide ? 220 + Math.random() * 110 : 120 + Math.random() * 140,
      t: 0,
      life: bolide ? 0.8 + Math.random() * 0.35 : 0.6 + Math.random() * 0.5,
      bolide,
    })
  }

  function getWarp(now: number) {
    if (!warpStart)
      return 0
    const elapsed = now - warpStart
    if (elapsed >= WARP_TOTAL_MS) {
      warpStart = 0
      return 0
    }
    if (elapsed <= WARP_HALF_MS)
      return easeInQuad(elapsed / WARP_HALF_MS)
    return 1 - easeOutCubic((elapsed - WARP_HALF_MS) / (WARP_TOTAL_MS - WARP_HALF_MS))
  }

  /** 白天铜版雕刻星图：同一套星空和极点，用网格、时角与墨线星点绘制 */
  function drawChart() {
    const a = ink
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const px = width / 2
    const py = height * POLE_Y

    // 1. 坐标网格、时角刻度与银河弧线
    ctx!.save()
    ctx!.translate(px, py)
    ctx!.rotate(angle)

    ctx!.lineWidth = 0.6
    ctx!.strokeStyle = rgba(INK, 0.09 * a)
    ctx!.beginPath()
    for (let k = 1; k <= 5; k++) {
      const r = (skyRadius * k) / 5
      ctx!.moveTo(r, 0)
      ctx!.arc(0, 0, r, 0, TAU)
    }
    ctx!.stroke()

    const rInner = 0.1 * skyRadius
    ctx!.strokeStyle = rgba(INK, 0.12 * a)
    ctx!.beginPath()
    for (let i = 0; i < 24; i += 6) {
      const theta = (i * TAU) / 24
      const c = Math.cos(theta)
      const s = Math.sin(theta)
      ctx!.moveTo(c * rInner, s * rInner)
      ctx!.lineTo(c * skyRadius, s * skyRadius)
    }
    ctx!.stroke()

    ctx!.setLineDash([1.5, 4])
    ctx!.strokeStyle = rgba(INK, 0.08 * a)
    ctx!.beginPath()
    for (let i = 0; i < 24; i++) {
      if (i % 6 === 0)
        continue
      const theta = (i * TAU) / 24
      const c = Math.cos(theta)
      const s = Math.sin(theta)
      ctx!.moveTo(c * rInner, s * rInner)
      ctx!.lineTo(c * skyRadius, s * skyRadius)
    }
    ctx!.stroke()
    ctx!.setLineDash([])

    ctx!.font = `italic 11px ${CHART_FONT}`
    ctx!.fillStyle = rgba(INK, 0.32 * a)
    ctx!.textAlign = 'center'
    ctx!.textBaseline = 'middle'
    const labelR = 0.8 * skyRadius + 12
    for (let i = 0; i < 24; i += 2) {
      const theta = (i * TAU) / 24
      ctx!.save()
      ctx!.rotate(theta)
      ctx!.translate(labelR, 0)
      // 极点在上方，屏幕上看得见的都是下半圈：下半圈的字反过来写，从圈外看才是正的
      ctx!.rotate(Math.sin(angle + theta) > 0 ? -Math.PI / 2 : Math.PI / 2)
      ctx!.fillText(`${i}h`, 0, 0)
      ctx!.restore()
    }

    // 银河虚线边界与拉丁文标注
    ctx!.setLineDash([1, 5])
    ctx!.strokeStyle = rgba(INK, 0.1 * a)
    ctx!.lineWidth = 0.7
    ctx!.beginPath()
    for (const k of [0.5, 0.7]) {
      const r = skyRadius * k
      ctx!.moveTo(r, 0)
      ctx!.arc(0, 0, r, 0, TAU)
    }
    ctx!.stroke()
    ctx!.setLineDash([])

    const bandR = 0.6 * skyRadius
    if (bandR > 0) {
      ctx!.font = `italic 13px ${CHART_FONT}`
      ctx!.fillStyle = rgba(INK, 0.28 * a)
      let theta = 0.35
      for (const ch of 'V I A   L A C T E A') {
        const step = (ctx!.measureText(ch).width + 4) / bandR
        ctx!.save()
        ctx!.rotate(theta + step / 2)
        ctx!.translate(bandR, 0)
        ctx!.rotate(Math.sin(angle + theta + step / 2) > 0 ? -Math.PI / 2 : Math.PI / 2)
        ctx!.fillText(ch, 0, 0)
        ctx!.restore()
        theta += step
      }
    }

    ctx!.restore()

    // 2. 星座线
    if (chains.length > 0) {
      ctx!.strokeStyle = rgba(INK, 0.55 * a)
      ctx!.lineWidth = 0.9
      ctx!.beginPath()
      for (const group of chains) {
        for (const edge of group.edges) {
          const p = stars[edge.a]
          const q = stars[edge.b]
          ctx!.moveTo(px + p.x * cos - p.y * sin, py + p.x * sin + p.y * cos)
          ctx!.lineTo(px + q.x * cos - q.y * sin, py + q.x * sin + q.y * cos)
        }
      }
      ctx!.stroke()
    }

    // 3. 暗星（取三分之一保持纸面疏朗）
    ctx!.fillStyle = rgba(INK, 0.45 * a)
    ctx!.beginPath()
    stars.forEach((s, i) => {
      if (s.kind !== 0 || i % 3 !== 0)
        return
      const x = px + s.x * cos - s.y * sin
      const y = py + s.x * sin + s.y * cos
      if (x < -2 || x > width + 2 || y < -2 || y > height + 2)
        return
      ctx!.moveTo(x + 0.55, y)
      ctx!.arc(x, y, 0.55, 0, TAU)
    })
    ctx!.fill()

    // 4. 中等星
    ctx!.fillStyle = rgba(INK, 0.82 * a)
    ctx!.beginPath()
    for (const s of activeStars) {
      if (s.kind !== 1)
        continue
      const x = px + s.x * cos - s.y * sin
      const y = py + s.x * sin + s.y * cos
      const r = s.r * 1.05
      if (x < -r - 2 || x > width + r + 2 || y < -r - 2 || y > height + r + 2)
        continue
      ctx!.moveTo(x + r, y)
      ctx!.arc(x, y, r, 0, TAU)
    }
    ctx!.fill()

    // 5. 亮星（先挖纸色留白再画墨点，主星带八道铜版芒线）
    for (const s of activeStars) {
      if (s.kind < 2)
        continue
      const x = px + s.x * cos - s.y * sin
      const y = py + s.x * sin + s.y * cos
      const margin = s.kind === 3 ? s.r * 7 + 4 : s.r * 1.5 + 4
      if (x < -margin || x > width + margin || y < -margin || y > height + margin)
        continue

      const discR = s.kind === 3 ? s.r * 1.7 : s.r * 1.5
      const cutoutR = discR + (s.kind === 3 ? 2 : 1.6)

      ctx!.fillStyle = rgba(PAPER, a)
      ctx!.beginPath()
      ctx!.arc(x, y, cutoutR, 0, TAU)
      ctx!.fill()

      ctx!.fillStyle = rgba(INK, (s.kind === 3 ? 1 : 0.85) * a)
      ctx!.beginPath()
      ctx!.arc(x, y, discR, 0, TAU)
      ctx!.fill()

      if (s.kind === 3) {
        const inner = s.r * 1.9
        const outerMain = s.r * 7
        const outerDiag = s.r * 4
        ctx!.strokeStyle = rgba(INK, 0.8 * a)
        ctx!.lineWidth = 0.8
        ctx!.beginPath()
        for (let k = 0; k < 8; k++) {
          const theta = (k * TAU) / 8
          const outer = k % 2 === 0 ? outerMain : outerDiag
          const c = Math.cos(theta)
          const sn = Math.sin(theta)
          ctx!.moveTo(x + c * inner, y + sn * inner)
          ctx!.lineTo(x + c * outer, y + sn * outer)
        }
        ctx!.stroke()
      }
    }

    ctx!.globalAlpha = 1
  }

  function draw(now: number) {
    ctx!.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx!.clearRect(0, 0, width, height)
    if (ink > 0.002)
      drawChart()
    if (intensity <= 0)
      return

    const time = now / 1000
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const px = width / 2
    const py = height * POLE_Y
    const cx = width / 2
    const cy = height / 2

    const warp = animate ? getWarp(now) : 0
    let introT = INTRO_DURATION + 1
    if (introStart > 0) {
      introT = (now - introStart) / 1000
      if (introT >= INTRO_DURATION) {
        introStart = 0
        introDone = true
        try {
          sessionStorage.setItem(INTRO_KEY, '1')
        }
        catch {
          // 忽略隐私模式等存储限制
        }
      }
    }
    const inIntro = introStart > 0 && introT < INTRO_DURATION

    // 1. 暗星离屏底图
    if (deepLayer) {
      const layerIntro = inIntro ? easeOutCubic(clamp01((introT - 0.6) / 1.4)) : 1
      const layerAlpha = intensity * layerIntro * (1 - 0.6 * warp)
      if (layerAlpha > 0.002) {
        ctx!.save()
        ctx!.translate(px, py)
        ctx!.rotate(angle)
        ctx!.globalAlpha = layerAlpha
        ctx!.drawImage(deepLayer, -skyRadius, -skyRadius, skyRadius * 2, skyRadius * 2)
        ctx!.restore()
      }
    }

    // 2. 星座线（按组呼吸；开场时逐条延伸）
    if (chains.length > 0) {
      ctx!.lineWidth = 0.7
      ctx!.globalAlpha = 1
      for (const group of chains) {
        const breath = animate ? 0.6 + 0.4 * Math.sin(0.35 * time + group.phase) : 1
        ctx!.strokeStyle = rgba(TINTS[1], 0.13 * breath * intensity * (1 - 0.5 * warp))
        ctx!.beginPath()
        let hasLine = false
        for (const edge of group.edges) {
          const p = stars[edge.a]
          const q = stars[edge.b]
          const x1 = px + p.x * cos - p.y * sin
          const y1 = py + p.x * sin + p.y * cos
          const x2 = px + q.x * cos - q.y * sin
          const y2 = py + q.x * sin + q.y * cos

          if (inIntro) {
            const prog = easeOutCubic(clamp01((introT - edge.delay) / edge.span))
            if (prog <= 0)
              continue
            ctx!.moveTo(x1, y1)
            ctx!.lineTo(x1 + (x2 - x1) * prog, y1 + (y2 - y1) * prog)
            hasLine = true
          }
          else {
            ctx!.moveTo(x1, y1)
            ctx!.lineTo(x2, y2)
            hasLine = true
          }
        }
        if (hasLine)
          ctx!.stroke()
      }
    }

    const drawWarpStreak = (x: number, y: number, r: number, tint: number, alpha: number) => {
      const dx = x - cx
      const dy = y - cy
      const dist = Math.hypot(dx, dy)
      if (dist <= 1)
        return
      const streak = warp * dist * 0.35
      ctx!.globalAlpha = alpha
      ctx!.strokeStyle = FILLS[tint]
      ctx!.lineWidth = r
      ctx!.beginPath()
      ctx!.moveTo(x, y)
      ctx!.lineTo(x + (dx / dist) * streak, y + (dy / dist) * streak)
      ctx!.stroke()
    }

    // 3. 逐帧闪烁的暗星（约 15%）
    for (const s of twinklers) {
      const x = px + s.x * cos - s.y * sin
      const y = py + s.x * sin + s.y * cos
      if (x < -4 || x > width + 4 || y < -4 || y > height + 4)
        continue

      const introAlpha = inIntro ? easeOutCubic(clamp01((introT - 0.6) / 1.4)) : 1
      if (introAlpha <= 0.002)
        continue

      const horizon = 1 + 0.8 * clamp01(y / height)
      const twinkle = animate ? 1 + s.amp * horizon * Math.sin(s.f * time + s.ph) : 1
      const alpha = Math.min(1, s.a * twinkle * intensity * introAlpha)
      if (alpha <= 0.002)
        continue

      ctx!.globalAlpha = alpha
      ctx!.fillStyle = FILLS[s.tint]
      ctx!.beginPath()
      ctx!.arc(x, y, s.r, 0, TAU)
      ctx!.fill()

      if (warp > 0.005)
        drawWarpStreak(x, y, s.r, s.tint, alpha)
    }

    // 4. 中等星与亮星（kind 1–3）
    for (const s of activeStars) {
      const x = px + s.x * cos - s.y * sin
      const y = py + s.x * sin + s.y * cos
      const size = s.kind >= 2 ? s.r * (s.kind === 3 ? 30 : 18) : 4
      if (x < -size || x > width + size || y < -size || y > height + size)
        continue

      const introAlpha = inIntro ? easeOutCubic(clamp01((introT - s.delay) / s.fade)) : 1
      if (introAlpha <= 0.002)
        continue

      const horizon = 1 + 0.8 * clamp01(y / height)
      const factor = s.kind >= 2 ? 0.6 : 1
      const twinkle = animate ? 1 + s.amp * factor * horizon * Math.sin(s.f * time + s.ph) : 1
      const alpha = Math.min(1, s.a * twinkle * intensity * introAlpha)
      if (alpha <= 0.002)
        continue

      if (s.kind >= 2) {
        const shimmer = s.kind === 3 && animate
          ? 1 + 0.14 * horizon * Math.sin(s.f * 5.3 * time + s.ph * 2.1)
          : 1
        ctx!.globalAlpha = Math.min(1, alpha * shimmer)
        ctx!.drawImage(sprites[s.tint][s.kind === 3 ? 1 : 0], x - size / 2, y - size / 2, size, size)
        ctx!.globalAlpha = alpha
        ctx!.fillStyle = FILLS[s.tint]
        ctx!.beginPath()
        ctx!.arc(x, y, s.r * 0.75, 0, TAU)
        ctx!.fill()
      }
      else {
        ctx!.globalAlpha = alpha
        ctx!.fillStyle = FILLS[s.tint]
        ctx!.beginPath()
        ctx!.arc(x, y, s.r, 0, TAU)
        ctx!.fill()
      }

      if (warp > 0.005)
        drawWarpStreak(x, y, s.r, s.tint, alpha)
    }

    // 5. 流星（屏幕坐标，不随天空旋转）
    if (meteors.length > 0 && intensity > 0.05) {
      ctx!.save()
      ctx!.lineCap = 'round'
      for (const m of meteors) {
        const p = clamp01(m.t / m.life)
        const alpha = Math.sin(Math.PI * p) * intensity
        if (alpha <= 0.01)
          continue

        const ux = m.vx / m.speed
        const uy = m.vy / m.speed
        const len = Math.min(m.tail, m.speed * Math.max(0.02, m.t))
        const tx = m.x - ux * len
        const ty = m.y - uy * len

        const tint = m.bolide ? TINTS[2] : [255, 255, 255]
        const grad = ctx!.createLinearGradient(tx, ty, m.x, m.y)
        grad.addColorStop(0, rgba(tint, 0))
        grad.addColorStop(1, rgba(tint, 0.9 * alpha))

        ctx!.globalAlpha = 1
        ctx!.strokeStyle = grad
        ctx!.lineWidth = m.bolide ? 2.2 : 1.2
        ctx!.beginPath()
        ctx!.moveTo(tx, ty)
        ctx!.lineTo(m.x, m.y)
        ctx!.stroke()

        const glowSize = m.bolide ? 28 : 14
        ctx!.globalAlpha = alpha
        ctx!.drawImage(sprites[m.bolide ? 2 : 1][0], m.x - glowSize / 2, m.y - glowSize / 2, glowSize, glowSize)
      }
      ctx!.restore()
    }

    ctx!.globalAlpha = 1
  }

  function frame(now: number) {
    raf = 0

    // 文章页与普通页在静止过渡完成后降到约 30fps；白天星图静止后降到约 15fps
    const lowFpsNight = target > 0 && target < 0.5 && intensity === target && warpStart === 0 && introStart === 0
    const lowFpsDay = target === 0 && inkTarget > 0 && ink === inkTarget && intensity === 0 && warpStart === 0
    const minInterval = lowFpsDay ? 66 : lowFpsNight ? 32 : 0
    if (minInterval > 0 && lastDraw && now - lastDraw < minInterval) {
      raf = requestAnimationFrame(frame)
      return
    }

    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0
    last = now
    lastDraw = now

    if (animate && (intensity > 0 || ink > 0))
      angle = (angle + (TAU / PERIOD) * dt) % TAU

    intensity += (target - intensity) * Math.min(1, dt * 2.5)
    if (Math.abs(target - intensity) < 0.004)
      intensity = target

    ink += (inkTarget - ink) * Math.min(1, dt * 2.5)
    if (Math.abs(inkTarget - ink) < 0.004)
      ink = inkTarget

    if (canSpawnMeteors()) {
      if (nextMeteorAt === 0)
        scheduleMeteor(now, 3, 6)
      else if (now >= nextMeteorAt) {
        spawnMeteor()
        scheduleMeteor(now, 8, 22)
      }
      for (let i = meteors.length - 1; i >= 0; i--) {
        const m = meteors[i]
        m.t += dt
        m.x += m.vx * dt
        m.y += m.vy * dt
        if (m.t >= m.life)
          meteors.splice(i, 1)
      }
    }
    else {
      meteors = []
      nextMeteorAt = 0
    }

    draw(now)

    const running =
      (animate && (target > 0 || inkTarget > 0)) ||
      intensity !== target ||
      ink !== inkTarget ||
      warpStart > 0 ||
      introStart > 0 ||
      meteors.length > 0

    if (running)
      raf = requestAnimationFrame(frame)
    else {
      last = 0
      lastDraw = 0
    }
  }

  /** 绑定首页进入时间线的点击跃迁（画布跨页保留，每次 page-load 检查绑定） */
  function bindEnter() {
    const enter = document.querySelector<HTMLAnchorElement>('.enter')
    if (!enter || enter.dataset.warpBound === '1')
      return
    enter.dataset.warpBound = '1'
    enter.addEventListener('click', (event) => {
      if (event.defaultPrevented || event.button !== 0)
        return
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
        return
      if (!animate || !root.classList.contains('dark'))
        return

      event.preventDefault()
      if (warpStart > 0)
        return

      warpStart = performance.now()
      if (!raf) {
        last = 0
        raf = requestAnimationFrame(frame)
      }
      const href = enter.href
      window.clearTimeout(warpNavTimer)
      warpNavTimer = window.setTimeout(() => {
        navigate(href)
      }, WARP_NAV_MS)
    })
  }

  /** 页面或明暗主题变了：调整星光强度，必要时启动动画 */
  function refresh() {
    currentPage = document.querySelector('.page')?.getAttribute('data-page') ?? 'page'
    const dark = root.classList.contains('dark')
    animate = !reduce.matches
    target = dark ? (LEVELS[currentPage] ?? 0.42) : 0
    inkTarget = dark ? 0 : (INK_LEVELS[currentPage] ?? 0)
    if (root.classList.contains('theme-vt')) {
      // 主题切换是一圈圆形揭幕，新旧两张截图里都要是完整的一幕：
      // 渐变中的星空会在揭幕结束的那一瞬突然跳出来，所以这里直接到位
      intensity = target
      ink = inkTarget
      meteors = []
      nextMeteorAt = 0
      if (target > 0) {
        introStart = 0
        introDone = true
      }
      draw(performance.now())
    }

    bindEnter()

    if (!animate) {
      introStart = 0
      warpStart = 0
      meteors = []
      nextMeteorAt = 0
      intensity = target
      ink = inkTarget
      draw(performance.now())
      return
    }

    if (currentPage !== 'home' && introStart > 0) {
      introStart = 0
      introDone = true
    }

    if (dark && currentPage === 'home' && !introDone && introStart === 0) {
      introStart = performance.now()
      if (intensity === 0)
        intensity = target
    }

    if (!canSpawnMeteors()) {
      meteors = []
      nextMeteorAt = 0
    }
    else if (nextMeteorAt === 0) {
      const waitFrom = introStart > 0 ? introStart + INTRO_DURATION * 1000 : performance.now()
      scheduleMeteor(waitFrom, 3, 6)
    }

    // 没有夜空也没有白天星图时不再空转
    if (target === 0 && intensity === 0 && inkTarget === 0 && ink === 0 && warpStart === 0) {
      last = 0
      lastDraw = 0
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
