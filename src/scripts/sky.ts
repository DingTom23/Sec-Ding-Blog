/**
 * 星图。
 *
 * 整片天空围绕画面上方之外的一个极点缓慢旋转。夜里照着照片的样子画：
 * 星是发白的小亮核加一圈柔光，暗星极多、亮星极少，最亮的几颗带十字星芒，
 * 一条有云团和暗尘带的银河横过天空，底部有一点天光；星座线是两头留空的淡金细线。
 * 首页有一次性的星图浮现开场与点击跃迁，首页和时间线会偶尔划过流星。
 * 白天在同一片位置画成纸上的墨色星空，日夜切换时两种画法原地交叉淡入淡出；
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

/**
 * 夜空按照片的样子画：星是一个发白的小亮核加一圈柔光，越亮光晕越大；
 * 暗星极多、亮星极少；颜色很淡，只在光晕里透出来；最亮的几颗带细长的衍射星芒。
 */
/** 星色：按光谱型取的黑体颜色（蓝白、白、暖白、橙黄、橙），本身饱和度就很低 */
const SPECTRAL = [
  [170, 191, 255],
  [202, 215, 255],
  [248, 247, 255],
  [255, 244, 232],
  [255, 216, 168],
  [255, 190, 130],
]
/** 肉眼能看到的星里各光谱型的大致比例（亮星里蓝白星和橙色巨星偏多） */
const SPECTRAL_WEIGHTS = [0.1, 0.22, 0.2, 0.15, 0.27, 0.06]
/** 各档星的星等范围：kind 0 暗星、1 中等、2 亮星、3 最亮的那些 */
const MAG_RANGES = [[4.2, 7.4], [2.8, 4.2], [1.2, 2.8], [-1.2, 1.2]]
/** 星等换算成 0–1 的亮度时用的两端 */
const MAG_FAINT = 7.4
const MAG_SPAN = 8.6
/** 亮度超过它的星带衍射星芒（整片天空约七八颗，同屏两三颗） */
const SPIKE_FROM = 0.8
/** 银河云气：整片天空圆盘按这个边长算一张图，最浓处的不透明度 */
const NEBULA_SIZE = 512
const NEBULA_ALPHA = 0.2
/** 银河里分辨不出的微光星，只画进底图，不进白天的墨色星图 */
const MICRO_STARS = 9000
/** 画面底部的天光（地平线附近的大气辉光） */
const AIRGLOW = [30, 42, 68]
/** 星座线是淡金色的，像星图上的标注 */
const LINE_GOLD = [233, 201, 138]
/** 火流星的颜色 */
const BOLIDE = [255, 224, 170]
/** 白天铜版星图颜色与页面显隐强度 */
const INK = [27, 26, 23]
const PAPER = [233, 218, 178]
const INK_LEVELS: Record<string, number> = {
  home: 0.85,
  timeline: 0.3,
  article: 0,
  page: 0,
}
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
  /** 0 暗星，1 中等，2 亮星，3 最亮（白天星图也按它分档） */
  kind: number
  /** 夜里用：亮度 0–1（由星等换算）、光谱型序号、颜色 */
  b: number
  ci: number
  fill: string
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

interface MicroStar {
  nx: number
  ny: number
  r: number
  a: number
}

const rgba = ([r, g, b]: number[], alpha: number) => `rgba(${r},${g},${b},${alpha})`
const mixWhite = ([r, g, b]: number[], t: number) => [r + (255 - r) * t, g + (255 - g) * t, b + (255 - b) * t].map(Math.round)
const STAR_FILLS = SPECTRAL.map(c => `rgb(${c.join(',')})`)
/** 亮核几乎是白的，只带一点本色 */
const CORE_FILLS = SPECTRAL.map(c => `rgb(${mixWhite(c, 0.65).join(',')})`)
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}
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

  /** 离屏缓存银河的云气和微光星，每帧旋转贴一次 */
  let deepLayer: HTMLCanvasElement | null = null
  /** 银河的云气和微光星（空闲时才算，算好后重画底图） */
  let nebula: HTMLCanvasElement | null = null
  let micro: MicroStar[] = []
  /** 不闪烁的暗星按颜色和亮度分组，每帧一组画一条路径（画进底图再放大会糊掉） */
  let dimGroups: { alpha: number, fill: string, stars: Star[] }[] = []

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

  const halos = SPECTRAL.map(makeHalo)
  const spikes = SPECTRAL.map(makeSpikes)

  /** 可复现的伪随机数，保证每次打开看到的是同一片星空 */
  function mulberry32(seed: number) {
    return () => {
      seed = (seed + 0x6D2B79F5) | 0
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }

  /**
   * 星的光晕（相机和眼睛里的散射）：中心带一点本色，向外很快变淡，再拖一圈很淡的外晕。
   * 亮核另外单独画，这里只有光晕。
   */
  function makeHalo(tint: number[]): HTMLCanvasElement {
    const size = 96
    const c = size / 2
    const sprite = document.createElement('canvas')
    sprite.width = sprite.height = size
    const g = sprite.getContext('2d')!
    const inner = mixWhite(tint, 0.35)
    const glow = g.createRadialGradient(c, c, 0, c, c, c)
    glow.addColorStop(0, rgba(inner, 0.9))
    glow.addColorStop(0.07, rgba(tint, 0.55))
    glow.addColorStop(0.18, rgba(tint, 0.2))
    glow.addColorStop(0.4, rgba(tint, 0.06))
    glow.addColorStop(0.7, rgba(tint, 0.016))
    glow.addColorStop(1, rgba(tint, 0))
    g.fillStyle = glow
    g.fillRect(0, 0, size, size)
    return sprite
  }

  /** 最亮的星上细长的十字衍射星芒：中间发白，往两头渐隐成本色 */
  function makeSpikes(tint: number[]): HTMLCanvasElement {
    const size = 256
    const c = size / 2
    const sprite = document.createElement('canvas')
    sprite.width = sprite.height = size
    const g = sprite.getContext('2d')!
    g.globalCompositeOperation = 'lighter'
    const inner = mixWhite(tint, 0.7)
    for (const horizontal of [true, false]) {
      for (const [thickness, alpha] of [[3, 0.08], [1, 0.45]]) {
        const ray = horizontal
          ? g.createLinearGradient(0, c, size, c)
          : g.createLinearGradient(c, 0, c, size)
        ray.addColorStop(0, rgba(tint, 0))
        ray.addColorStop(0.3, rgba(tint, alpha * 0.25))
        ray.addColorStop(0.5, rgba(inner, alpha))
        ray.addColorStop(0.7, rgba(tint, alpha * 0.25))
        ray.addColorStop(1, rgba(tint, 0))
        g.fillStyle = ray
        if (horizontal)
          g.fillRect(0, c - thickness / 2, size, thickness)
        else
          g.fillRect(c - thickness / 2, 0, thickness, size)
      }
    }
    return sprite
  }

  /** 仅生成一次归一化的整片星空，resize 时不重洗 */
  function build() {
    if (stars.length > 0)
      return

    const rand = mulberry32(SEED)
    const rand2 = mulberry32(SEED + 7919)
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

      // 原来在这里抽星色；保留这次取数，后面每颗星的位置才和以前一样（白天星图不变）
      rand()
      const twinkler = kind === 0 && rand() < 0.15

      // 夜里用的星等和颜色走另一串随机数，不打乱上面的位置
      const [lo, hi] = MAG_RANGES[kind]
      const steep = 10 ** (0.47 * (hi - lo))
      // 暗的一头星多、亮的一头星少：每亮一等，数量约少三倍
      const mag = lo + Math.log10(1 + rand2() * (steep - 1)) / 0.47
      let roll = rand2()
      let ci = 0
      while (ci < SPECTRAL_WEIGHTS.length - 1 && roll > SPECTRAL_WEIGHTS[ci]) {
        roll -= SPECTRAL_WEIGHTS[ci]
        ci++
      }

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
        kind,
        b: clamp01((MAG_FAINT - mag) / MAG_SPAN),
        ci,
        fill: STAR_FILLS[ci],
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

    const groups = new Map<number, { alpha: number, fill: string, stars: Star[] }>()
    for (const s of stars) {
      if (s.kind !== 0 || s.twinkler)
        continue
      const level = Math.min(7, Math.floor(dimAlpha(s) * 8))
      const key = s.ci * 8 + level
      if (!groups.has(key))
        groups.set(key, { alpha: (level + 0.5) / 8, fill: s.fill, stars: [] })
      groups.get(key)!.stars.push(s)
    }
    dimGroups = [...groups.values()]

    // 银河云气要逐像素算噪声，放到空闲时做，算好后重画一次底图
    const later = (fn: () => void) => (typeof window.requestIdleCallback === 'function'
      ? window.requestIdleCallback(fn, { timeout: 400 })
      : window.setTimeout(fn, 60))
    later(() => {
      buildMilkyWay()
      rebuildDeepLayer()
      if (!raf)
        draw(performance.now())
    })
  }

  /* ───────── 银河 ───────── */

  /** 整数格点上的伪随机值，0–1 */
  function hash2(x: number, y: number) {
    let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296
  }

  /** 平滑的值噪声 */
  function noise(x: number, y: number) {
    const xi = Math.floor(x)
    const yi = Math.floor(y)
    const xf = x - xi
    const yf = y - yi
    const u = xf * xf * (3 - 2 * xf)
    const v = yf * yf * (3 - 2 * yf)
    const a = hash2(xi, yi)
    const b = hash2(xi + 1, yi)
    const c = hash2(xi, yi + 1)
    const d = hash2(xi + 1, yi + 1)
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
  }

  /** 几层不同尺度的噪声叠起来，像云 */
  function fbm(x: number, y: number, octaves: number) {
    let sum = 0
    let amp = 0.5
    let norm = 0
    for (let o = 0; o < octaves; o++) {
      sum += amp * noise(x, y)
      norm += amp
      x = x * 2.03 + 17.1
      y = y * 2.03 + 9.7
      amp *= 0.5
    }
    return sum / norm
  }

  /**
   * 银河：沿着暗星聚集的那条环带（离极点六成半径处）铺一层云气，
   * 云团有浓有淡，中间夹着弯弯曲曲的暗尘带；再撒上分辨不出的微光星，暗尘带里少撒。
   * 坐标都是相对天空半径的，窗口尺寸变了不用重算。
   */
  function buildMilkyWay() {
    if (nebula)
      return
    const n = NEBULA_SIZE
    const density = new Float32Array(n * n)
    const canvasEl = document.createElement('canvas')
    canvasEl.width = canvasEl.height = n
    const g = canvasEl.getContext('2d')!
    const image = g.createImageData(n, n)
    const data = image.data
    const warm = [255, 230, 200]
    const cool = [178, 194, 255]

    for (let j = 0; j < n; j++) {
      const ny = (j + 0.5) / n * 2 - 1
      for (let i = 0; i < n; i++) {
        const nx = (i + 0.5) / n * 2 - 1
        const d = Math.hypot(nx, ny)
        if (d < 0.32 || d > 0.92)
          continue
        // 环带本身也弯一点，不是正圆
        const dw = d + (fbm(nx * 2.2 + 5, ny * 2.2 + 3, 3) - 0.5) * 0.07
        const profile = Math.exp(-(((dw - 0.6) / 0.09) ** 2))
        if (profile < 0.01)
          continue
        // 沿着环带有一段特别浓（像人马座方向的银心）
        const theta = Math.atan2(ny, nx)
        const core = 0.55 + 0.45 * (0.5 + 0.5 * Math.cos(theta - 2.2)) ** 3
        const cloud = fbm(nx * 5 + 11, ny * 5 + 7, 5)
        let v = profile * core * (0.28 + 1.25 * smoothstep(0.38, 0.78, cloud))
        // 暗尘带：贴着环带中线、随噪声弯曲，一段有一段无
        const wig = (fbm(nx * 4 + 3, ny * 4 + 9, 3) - 0.5) * 0.06
        const lane = Math.exp(-(((dw - 0.6 - wig) / 0.018) ** 2)) * smoothstep(0.35, 0.65, fbm(nx * 6 + 21, ny * 6 + 4, 3))
        const blobs = smoothstep(0.6, 0.82, fbm(nx * 11 + 2, ny * 11 + 8, 3)) * 0.6
        v *= (1 - 0.85 * lane) * (1 - blobs)
        v = clamp01(v)
        density[j * n + i] = v

        const t = clamp01(profile * core) ** 1.4
        const k = (j * n + i) * 4
        data[k] = cool[0] + (warm[0] - cool[0]) * t
        data[k + 1] = cool[1] + (warm[1] - cool[1]) * t
        data[k + 2] = cool[2] + (warm[2] - cool[2]) * t
        data[k + 3] = 255 * NEBULA_ALPHA * v
      }
    }
    g.putImageData(image, 0, 0)
    nebula = canvasEl

    // 微光星按云气浓淡撒：浓处多、暗尘带里少
    const rand = mulberry32(SEED + 104729)
    micro = []
    for (let tries = 0; tries < MICRO_STARS * 4 && micro.length < MICRO_STARS; tries++) {
      const theta = rand() * TAU
      const u = Math.max(rand(), Number.EPSILON)
      const dist = 0.6 + 0.13 * Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * rand())
      const nx = Math.cos(theta) * dist
      const ny = Math.sin(theta) * dist
      const i = Math.floor((nx + 1) / 2 * n)
      const j = Math.floor((ny + 1) / 2 * n)
      if (i < 0 || j < 0 || i >= n || j >= n)
        continue
      const v = density[j * n + i]
      if (rand() > 0.08 + 0.92 * v)
        continue
      micro.push({ nx, ny, r: 0.3 + rand() * 0.35, a: 0.1 + rand() * 0.25 + 0.3 * v })
    }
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

    // 1. 银河云气
    if (nebula) {
      g.imageSmoothingEnabled = true
      g.imageSmoothingQuality = 'high'
      g.drawImage(nebula, -skyRadius, -skyRadius, rawSide, rawSide)
    }

    // 2. 银河里分辨不出的微光星
    g.fillStyle = 'rgb(226,230,244)'
    for (const m of micro) {
      g.globalAlpha = m.a
      g.beginPath()
      g.arc(m.nx * skyRadius, m.ny * skyRadius, m.r, 0, TAU)
      g.fill()
    }

    g.globalAlpha = 1
  }

  /** 暗星：很小的点，亮度跟着星等走 */
  function dimRadius(s: Star) {
    return 0.38 + 0.6 * s.b
  }

  function dimAlpha(s: Star) {
    return Math.min(1, 0.18 + 2 * s.b)
  }

  /** 闪烁：几种频率叠在一起的不规则抖动，越靠近画面底部（地平线）越明显 */
  function twinkle(s: Star, time: number, y: number, strength: number) {
    if (!animate)
      return 1
    const horizon = 1 + 0.8 * clamp01(y / height)
    const t = s.f * 1.7 * time
    const wave = 0.55 * Math.sin(t + s.ph)
      + 0.3 * Math.sin(2.37 * t + 1.3 * s.ph)
      + 0.15 * Math.sin(5.11 * t + 2.2 * s.ph)
    return 1 + s.amp * strength * horizon * wave
  }

  /** 光晕直径、亮核半径：都随亮度变大，最亮的星光晕能到四五十像素 */
  function haloSize(s: Star) {
    return 6 + 70 * s.b ** 3
  }

  function coreRadius(s: Star) {
    return 0.35 + 1.25 * s.b ** 1.6
  }

  /** 星座线在星旁边留出的空隙 */
  function lineGap(s: Star) {
    return 3.5 + 7 * s.b ** 2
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

  /** 白天的墨色星空：同一套星空和极点，星座线和夜里一样缓缓呼吸 */
  function drawChart(now: number) {
    const a = ink
    const time = now / 1000
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const px = width / 2
    const py = height * POLE_Y

    // 1. 星座线（按组呼吸）
    if (chains.length > 0) {
      ctx!.lineWidth = 0.9
      for (const group of chains) {
        const breath = animate ? 0.7 + 0.3 * Math.sin(0.35 * time + group.phase) : 1
        ctx!.strokeStyle = rgba(INK, 0.55 * breath * a)
        ctx!.beginPath()
        for (const edge of group.edges) {
          const p = stars[edge.a]
          const q = stars[edge.b]
          ctx!.moveTo(px + p.x * cos - p.y * sin, py + p.x * sin + p.y * cos)
          ctx!.lineTo(px + q.x * cos - q.y * sin, py + q.x * sin + q.y * cos)
        }
        ctx!.stroke()
      }
    }

    // 2. 暗星（取三分之一保持纸面疏朗）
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

    // 3. 中等星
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

    // 4. 亮星（先挖纸色留白再画墨点，主星带八道铜版芒线）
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
      drawChart(now)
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

    // 0. 天光：画面底部（地平线方向）的天空微微发亮，不随天空旋转
    const skyglow = intensity * (1 - 0.5 * warp)
    if (skyglow > 0.002) {
      const top = height * 0.3
      const glow = ctx!.createLinearGradient(0, top, 0, height)
      glow.addColorStop(0, rgba(AIRGLOW, 0))
      glow.addColorStop(1, rgba(AIRGLOW, 0.3 * skyglow))
      ctx!.fillStyle = glow
      ctx!.fillRect(0, top, width, height - top)
    }

    // 1. 银河与暗星的离屏底图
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

    // 1.5 不闪烁的暗星：每组一条路径，屏幕外的跳过
    const dimIntro = inIntro ? easeOutCubic(clamp01((introT - 0.6) / 1.4)) : 1
    const dimBase = intensity * dimIntro * (1 - 0.6 * warp)
    if (dimBase > 0.002) {
      for (const group of dimGroups) {
        ctx!.globalAlpha = Math.min(1, group.alpha * dimBase)
        ctx!.fillStyle = group.fill
        ctx!.beginPath()
        for (const s of group.stars) {
          const x = px + s.x * cos - s.y * sin
          const y = py + s.x * sin + s.y * cos
          if (x < -1 || x > width + 1 || y < -1 || y > height + 1)
            continue
          const r = dimRadius(s)
          ctx!.moveTo(x + r, y)
          ctx!.arc(x, y, r, 0, TAU)
        }
        ctx!.fill()
      }
      ctx!.globalAlpha = 1
    }

    // 2. 星座线：淡金色细线，两头离星留出空隙；按组呼吸，开场时逐条延伸
    if (chains.length > 0) {
      ctx!.lineWidth = 0.6
      ctx!.globalAlpha = 1
      for (const group of chains) {
        const breath = animate ? 0.7 + 0.3 * Math.sin(0.35 * time + group.phase) : 1
        ctx!.strokeStyle = rgba(LINE_GOLD, 0.22 * breath * intensity * (1 - 0.5 * warp))
        ctx!.beginPath()
        let hasLine = false
        for (const edge of group.edges) {
          const p = stars[edge.a]
          const q = stars[edge.b]
          const x1 = px + p.x * cos - p.y * sin
          const y1 = py + p.x * sin + p.y * cos
          const x2 = px + q.x * cos - q.y * sin
          const y2 = py + q.x * sin + q.y * cos
          const length = Math.hypot(x2 - x1, y2 - y1)
          const gapA = lineGap(p)
          const gapB = lineGap(q)
          if (length <= gapA + gapB + 4)
            continue
          const ux = (x2 - x1) / length
          const uy = (y2 - y1) / length
          const sx = x1 + ux * gapA
          const sy = y1 + uy * gapA
          let reach = length - gapA - gapB

          if (inIntro) {
            const prog = easeOutCubic(clamp01((introT - edge.delay) / edge.span))
            if (prog <= 0)
              continue
            reach *= prog
          }
          ctx!.moveTo(sx, sy)
          ctx!.lineTo(sx + ux * reach, sy + uy * reach)
          hasLine = true
        }
        if (hasLine)
          ctx!.stroke()
      }
    }

    const drawWarpStreak = (x: number, y: number, r: number, fill: string, alpha: number) => {
      const dx = x - cx
      const dy = y - cy
      const dist = Math.hypot(dx, dy)
      if (dist <= 1)
        return
      const streak = warp * dist * 0.35
      ctx!.globalAlpha = alpha
      ctx!.strokeStyle = fill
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

      const alpha = Math.min(1, dimAlpha(s) * twinkle(s, time, y, 1) * intensity * introAlpha)
      if (alpha <= 0.002)
        continue

      const r = dimRadius(s)
      ctx!.globalAlpha = alpha
      ctx!.fillStyle = s.fill
      ctx!.beginPath()
      ctx!.arc(x, y, r, 0, TAU)
      ctx!.fill()

      if (warp > 0.005)
        drawWarpStreak(x, y, r, s.fill, alpha)
    }

    // 4. 中等星与亮星：光晕叠加发光，中间一个发白的亮核；最亮的几颗加十字星芒
    ctx!.globalCompositeOperation = 'lighter'
    for (const s of activeStars) {
      const x = px + s.x * cos - s.y * sin
      const y = py + s.x * sin + s.y * cos
      const halo = haloSize(s)
      const spikeLength = s.b > SPIKE_FROM ? 30 + 260 * (s.b - SPIKE_FROM) : 0
      const margin = Math.max(halo, spikeLength) / 2 + 2
      if (x < -margin || x > width + margin || y < -margin || y > height + margin)
        continue

      const introAlpha = inIntro ? easeOutCubic(clamp01((introT - s.delay) / s.fade)) : 1
      if (introAlpha <= 0.002)
        continue

      const tw = twinkle(s, time, y, s.kind >= 2 ? 0.45 : 0.7)
      const base = intensity * introAlpha
      if (base * tw <= 0.002)
        continue

      ctx!.globalAlpha = Math.min(1, (0.25 + 0.6 * s.b) * base * tw)
      ctx!.drawImage(halos[s.ci], x - halo / 2, y - halo / 2, halo, halo)

      if (spikeLength > 0) {
        ctx!.globalAlpha = Math.min(1, 0.7 * base * (0.85 + 0.15 * tw))
        ctx!.drawImage(spikes[s.ci], x - spikeLength / 2, y - spikeLength / 2, spikeLength, spikeLength)
      }

      const r = coreRadius(s)
      const coreAlpha = Math.min(1, (0.3 + 1.7 * s.b) * base * tw)
      ctx!.globalAlpha = coreAlpha
      ctx!.fillStyle = CORE_FILLS[s.ci]
      ctx!.beginPath()
      ctx!.arc(x, y, r, 0, TAU)
      ctx!.fill()

      if (warp > 0.005)
        drawWarpStreak(x, y, r, CORE_FILLS[s.ci], coreAlpha)
    }
    ctx!.globalCompositeOperation = 'source-over'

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

        const tint = m.bolide ? BOLIDE : [255, 255, 255]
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

        const glowSize = m.bolide ? 34 : 18
        ctx!.globalAlpha = alpha
        ctx!.drawImage(halos[m.bolide ? 4 : 2], m.x - glowSize / 2, m.y - glowSize / 2, glowSize, glowSize)
      }
      ctx!.restore()
    }

    ctx!.globalAlpha = 1
  }

  function frame(now: number) {
    raf = 0

    // 文章页与普通页、以及白天星图，在过渡完成后都降到约 30fps
    const lowFpsNight = target > 0 && target < 0.5 && intensity === target && warpStart === 0 && introStart === 0
    const lowFpsDay = target === 0 && inkTarget > 0 && ink === inkTarget && intensity === 0 && warpStart === 0
    const minInterval = lowFpsDay || lowFpsNight ? 32 : 0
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
  function refresh(event?: Event) {
    currentPage = document.querySelector('.page')?.getAttribute('data-page') ?? 'page'
    const dark = root.classList.contains('dark')
    animate = !reduce.matches
    target = dark ? (LEVELS[currentPage] ?? 0.42) : 0
    inkTarget = dark ? 0 : (INK_LEVELS[currentPage] ?? 0)
    // 切到夜里不再重放开场
    if (event?.type === 'theme-change' && dark) {
      introStart = 0
      introDone = true
    }
    if (root.classList.contains('theme-vt')) {
      // 圆形揭幕：新旧两张截图里都要是完整的一幕，
      // 渐变中的星空会在揭幕结束的那一瞬突然跳出来，所以这里直接到位；
      // 原地渐变时则让星光与墨线各自缓动过去
      intensity = target
      ink = inkTarget
      meteors = []
      nextMeteorAt = 0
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
