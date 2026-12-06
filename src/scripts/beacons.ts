/**
 * 首页的十颗「文章星」。
 *
 * 最近十篇文章各是一颗星，按新旧连成一条星座线。出现时从最新的一颗开始，
 * 一颗一颗亮起、连线，像把一条时间线画在天上。之后整条星座绕着头像缓慢转动，
 * 每颗星各自微微漂移、忽明忽暗。
 * 鼠标放上去，星座停住，那颗星稳稳亮着并显示标题；点一下放出一圈光，再进入文章。
 *
 * 星光和连线画在画布上；链接只是透明的热区，跟着星星走，负责悬停、键盘和标题。
 * 位置按头像和简介实际占的范围来算，窗口尺寸变了会重排。
 * 这段脚本只执行一次，所以每次进入首页都要重新找元素、重新挂监听。
 */
import { navigate } from 'astro:transitions/client'

const TAU = Math.PI * 2
/** 星座绕头像转一圈的时间（秒） */
const PERIOD = 24 * 60
/** 星光和连线的颜色：夜空里的纸金色，以及白天的墨与纸 */
const GOLD = [233, 201, 138]
const WARM = [255, 244, 222]
const INK = [27, 26, 23]
const PAPER = [233, 218, 178]
/** 宽屏：从正上方开始，顺时针一圈。[角度（度）, 离中心的远近]，疏密不均，像一片真的星座 */
const RING: [number, number][] = [
  [-90, 1],
  [-48, 0.84],
  [-14, 1.1],
  [22, 0.92],
  [58, 1.06],
  [96, 0.98],
  [131, 0.86],
  [160, 1.08],
  [196, 0.9],
  [236, 1.04],
]
/** 窄屏：上下各一排，每排五颗的横向位置 */
const COLUMNS = [0.13, 0.31, 0.5, 0.69, 0.87]
/** 标题和星之间的空隙 */
const GAP = 36
/** 标题离窗口边缘至少这么远 */
const EDGE = 10
/** 放出一圈光之后，等这么久再换页 */
const BURST_MS = 520
/** 流光每秒走几段线 */
const FLOW = 0.55
/** 星芒贴图的边长（像素） */
const SPRITE = 384

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
const easeOut = (t: number) => 1 - (1 - t) ** 3
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
const rgba = (color: number[], alpha: number) => `rgba(${color[0]}, ${color[1]}, ${color[2]}, ${alpha})`

/** 可复现的伪随机数：每颗星的节奏都不一样，但每次打开看到的是同一片星座 */
function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 光晕和星核：中心很亮，向外按平方反比一样迅速淡下去 */
function makeGlow(): HTMLCanvasElement {
  const c = SPRITE / 2
  const sprite = document.createElement('canvas')
  sprite.width = sprite.height = SPRITE
  const g = sprite.getContext('2d')!
  const halo = g.createRadialGradient(c, c, 0, c, c, c)
  halo.addColorStop(0, rgba(WARM, 0.95))
  halo.addColorStop(0.03, 'rgba(255, 238, 204, 0.72)')
  halo.addColorStop(0.08, 'rgba(240, 212, 158, 0.3)')
  halo.addColorStop(0.18, rgba(GOLD, 0.11))
  halo.addColorStop(0.4, rgba(GOLD, 0.035))
  halo.addColorStop(0.7, rgba(GOLD, 0.01))
  halo.addColorStop(1, rgba(GOLD, 0))
  g.fillStyle = halo
  g.fillRect(0, 0, SPRITE, SPRITE)
  return sprite
}

/** 星芒：四根细长的针，斜向还有四根短的；每根针都是根部亮、尖端淡 */
function makeRays(): HTMLCanvasElement {
  const c = SPRITE / 2
  const sprite = document.createElement('canvas')
  sprite.width = sprite.height = SPRITE
  const g = sprite.getContext('2d')!
  g.globalCompositeOperation = 'lighter'

  const needle = (deg: number, length: number, half: number, alpha: number) => {
    g.save()
    g.translate(c, c)
    g.rotate((deg * Math.PI) / 180)
    const fade = g.createLinearGradient(0, 0, length, 0)
    fade.addColorStop(0, rgba(WARM, alpha))
    fade.addColorStop(0.3, `rgba(240, 214, 164, ${alpha * 0.5})`)
    fade.addColorStop(1, rgba(GOLD, 0))
    g.fillStyle = fade
    g.beginPath()
    g.moveTo(0, -half)
    g.lineTo(length, 0)
    g.lineTo(0, half)
    g.closePath()
    g.fill()
    g.restore()
  }

  for (const deg of [0, 90, 180, 270]) {
    needle(deg, c * 0.98, 3.2, 0.16)
    needle(deg, c * 0.98, 1.1, 0.85)
  }
  for (const deg of [45, 135, 225, 315]) {
    needle(deg, c * 0.5, 2.2, 0.1)
    needle(deg, c * 0.5, 0.8, 0.38)
  }
  return sprite
}

let sprites: { glow: HTMLCanvasElement, rays: HTMLCanvasElement } | null = null

interface Star {
  el: HTMLElement
  link: HTMLAnchorElement
  label: HTMLElement
  index: number
  /** 屏幕坐标 */
  x: number
  y: number
  /** 宽屏：环上的角度和离中心的远近 */
  angle: number
  radius: number
  /** 窄屏：基准位置 */
  bx: number
  by: number
  /** 漂移：幅度、角速度、相位 */
  ax: number
  ay: number
  wx: number
  wy: number
  px: number
  py: number
  /** 宽屏：离中心的远近也会轻微起伏 */
  wr: number
  pr: number
  /** 明暗：两个正弦叠加，节奏不规则 */
  f1: number
  f2: number
  p1: number
  p2: number
  /** 偶尔迸一下：间隔（秒）和起始相位 */
  spark: number
  sparkAt: number
  /** 亮度，已缓动 */
  glow: number
  /** 被按住的程度 0–1，已缓动 */
  hot: number
  hover: boolean
  focus: boolean
  armed: boolean
}

let session: AbortController | null = null
let raf = 0

function init() {
  // 上一次进入首页时留下的监听和动画先清掉
  session?.abort()
  session = null
  cancelAnimationFrame(raf)
  raf = 0

  const root = document.getElementById('beacons')
  const canvas = root?.querySelector<HTMLCanvasElement>('.beacons__sky')
  const ctx = canvas?.getContext('2d')
  if (!root || !canvas || !ctx)
    return

  const { signal } = (session = new AbortController())
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
  const rand = mulberry32(10)
  const pick = (min: number, span: number) => min + rand() * span
  sprites ??= { glow: makeGlow(), rays: makeRays() }
  const { glow, rays } = sprites

  const stars: Star[] = [...root.querySelectorAll<HTMLElement>('.beacon')].map((el, index) => {
    const [deg, radius] = RING[index % RING.length]
    return {
      el,
      link: el.querySelector<HTMLAnchorElement>('.beacon__link')!,
      label: el.querySelector<HTMLElement>('.beacon__label')!,
      index,
      x: 0,
      y: 0,
      angle: (deg * Math.PI) / 180,
      radius,
      bx: 0,
      by: 0,
      ax: pick(4, 3),
      ay: pick(3.5, 2.5),
      wx: TAU / pick(38, 20),
      wy: TAU / pick(46, 24),
      px: pick(0, TAU),
      py: pick(0, TAU),
      wr: TAU / pick(50, 30),
      pr: pick(0, TAU),
      f1: TAU / pick(3.2, 2.6),
      f2: TAU / pick(1.3, 1.1),
      p1: pick(0, TAU),
      p2: pick(0, TAU),
      spark: pick(6, 8),
      sparkAt: pick(0, 1),
      glow: 0,
      hot: 0,
      hover: false,
      focus: false,
      armed: false,
    }
  })
  if (stars.length === 0)
    return

  let vw = 0
  let vh = 0
  let dpr = 1
  /** 头像和简介的中心，以及星座所在椭圆的半径 */
  let cx = 0
  let cy = 0
  let rx = 0
  let ry = 0
  let rxDay = 0
  let ryDay = 0
  let narrow = false
  let dayOk = false
  let dark = document.documentElement.classList.contains('dark')
  let spread = dark ? 0 : 1
  const shown = () => dark || dayOk
  /** 整体透明度：在夜间或宽屏白天显示 */
  let alpha = dark ? 1 : 0
  /** 运动用的时间：星座被按住时停住 */
  let clock = 0
  /** 真实时间：明暗和动效一直走 */
  let real = 0
  let flow = 1
  let last = 0
  let burst: { index: number, start: number } | null = null

  function layout() {
    const p = document.querySelector('.profile')?.getBoundingClientRect()
    if (!p)
      return

    cx = p.left + p.width / 2
    cy = p.top + p.height / 2
    narrow = vw < 640
    dayOk = vw >= 1100
    const hint = document.querySelector('.home__hint')?.getBoundingClientRect()
    const hintTop = hint ? hint.top : vh - 70

    if (narrow) {
      // 窄屏：头像上面一排、社交按钮下面一排（放在简介和底部提示之间）；下面放不下时，两排都放在上面。
      // 下面一排从右往左排，和上面一排连起来正好是一条折返的线。
      const room = hintTop - p.bottom
      const rows = room >= 110 ? [p.top - 125, p.bottom + room / 2] : [p.top - 150, p.top - 75]
      stars.forEach((s, i) => {
        const top = i < 5
        s.bx = vw * COLUMNS[top ? i : 9 - i] + (i % 2 ? 6 : -6)
        s.by = rows[top ? 0 : 1] + ((i % 3) - 1) * (top ? 14 : 8)
      })
      rxDay = rx
      ryDay = ry
    }
    else {
      rx = clamp(vw * 0.34, p.width / 2 + 150, vw / 2 - 70)
      // 上下留出余量：最上面和最下面的星不会碰到窗口边缘和底部提示
      ry = Math.max(
        p.height / 2 + 40,
        Math.min(Math.max(vh * 0.3, p.height / 2 + 110), (hintTop - 44 - cy) / 1.1, (cy - 36) / 1.1),
      )

      const plate = document.querySelector('.plate')?.getBoundingClientRect()
      if (plate && plate.width > 0) {
        rxDay = clamp((plate.width / 2 + 30) / 0.84, rx, vw / 2 - 40)
        ryDay = clamp((plate.height / 2 + 28) / 0.84, ry, Math.min((hintTop - 20 - cy) / 1.1, (cy - 20) / 1.1))
      }
      else {
        rxDay = rx
        ryDay = ry
      }
    }
  }

  function resize() {
    vw = window.innerWidth
    vh = window.innerHeight
    dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas!.width = Math.round(vw * dpr)
    canvas!.height = Math.round(vh * dpr)
    layout()
  }

  const held = (s: Star) => s.hover || s.focus || s.armed

  function advance(dt: number) {
    flow += ((stars.some(held) ? 0 : 1) - flow) * (1 - Math.exp(-dt * 5))
    clock += dt * flow

    for (const s of stars) {
      const dx = s.ax * Math.sin(clock * s.wx + s.px)
      const dy = s.ay * Math.sin(clock * s.wy + s.py)
      if (narrow) {
        s.x = s.bx + dx
        s.y = s.by + dy
      }
      else {
        const a = s.angle + (clock * TAU) / PERIOD
        const k = s.radius * (1 + 0.025 * Math.sin(clock * s.wr + s.pr))
        const curRx = rx + (rxDay - rx) * spread
        const curRy = ry + (ryDay - ry) * spread
        s.x = cx + Math.cos(a) * curRx * k + dx
        s.y = cy + Math.sin(a) * curRy * k + dy
      }

      // 忽明忽暗：两个快慢不同的正弦叠在一起；被按住时稳稳亮着
      const wave = 0.6 * Math.sin(real * s.f1 + s.p1) + 0.4 * Math.sin(real * s.f2 + s.p2)
      const target = held(s) ? 1.25 : 0.6 + 0.4 * wave
      s.glow += (target - s.glow) * (1 - Math.exp(-dt * (held(s) ? 12 : 20)))
      s.hot += ((held(s) ? 1 : 0) - s.hot) * (1 - Math.exp(-dt * 10))
      s.el.style.transform = `translate3d(${s.x.toFixed(2)}px, ${s.y.toFixed(2)}px, 0)`
    }
  }

  /** 白天模式：墨色雕刻八角星与希腊字母编号 */
  function renderInk() {
    const still = reduce.matches
    ctx!.globalCompositeOperation = 'source-over'

    // 连线
    for (let k = 0; k < stars.length - 1; k++) {
      const a = stars[k]
      const b = stars[k + 1]
      const drawn = still ? 1 : easeInOut(clamp((real - 0.5 - k * 0.14) / 0.55, 0, 1))
      if (drawn <= 0)
        continue

      const x2 = a.x + (b.x - a.x) * drawn
      const y2 = a.y + (b.y - a.y) * drawn
      const near = Math.max(a.hot, b.hot)
      ctx!.strokeStyle = rgba(INK, 0.5 * alpha)
      ctx!.lineWidth = 0.9 + 0.6 * near
      ctx!.beginPath()
      ctx!.moveTo(a.x, a.y)
      ctx!.lineTo(x2, y2)
      ctx!.stroke()

      if (drawn < 1) {
        ctx!.fillStyle = rgba(INK, 0.7 * alpha)
        ctx!.beginPath()
        ctx!.arc(x2, y2, 1.6, 0, TAU)
        ctx!.fill()
      }
    }

    // 雕刻八角星与希腊字母
    const greek = 'αβγδεζηθικ'
    for (const s of stars) {
      const appear = still ? 1 : easeOut(clamp((real - 0.1 - s.index * 0.09) / 0.8, 0, 1))
      if (appear <= 0)
        continue

      const R = 7 * (1 - 0.04 * s.index) * (narrow ? 0.8 : 1) * (1 + 0.25 * s.hot) * (0.4 + 0.6 * appear)
      const starAlpha = alpha * appear

      ctx!.fillStyle = rgba(PAPER, starAlpha)
      ctx!.beginPath()
      ctx!.arc(s.x, s.y, R * 1.1, 0, TAU)
      ctx!.fill()

      ctx!.fillStyle = rgba(INK, 0.9 * starAlpha)
      ctx!.beginPath()
      for (let i = 0; i < 16; i++) {
        const theta = (i * TAU) / 16
        const rad = i % 2 === 1 ? 0.3 * R : i % 4 === 0 ? R : 0.6 * R
        const vx = s.x + Math.cos(theta) * rad
        const vy = s.y + Math.sin(theta) * rad
        if (i === 0)
          ctx!.moveTo(vx, vy)
        else
          ctx!.lineTo(vx, vy)
      }
      ctx!.closePath()
      ctx!.fill()

      if (s.index === 0) {
        ctx!.strokeStyle = rgba(INK, 0.35 * starAlpha)
        ctx!.lineWidth = 0.8
        ctx!.beginPath()
        ctx!.arc(s.x, s.y, R * 1.6, 0, TAU)
        ctx!.stroke()
      }

      const labelAlpha = 0.55 * starAlpha * (1 - s.hot)
      if (labelAlpha > 0.01) {
        ctx!.font = "italic 12px 'Noto Serif SC', serif"
        ctx!.fillStyle = rgba(INK, labelAlpha)
        ctx!.textAlign = 'left'
        ctx!.textBaseline = 'middle'
        ctx!.fillText(greek[s.index] ?? '', s.x + R + 4, s.y - R - 2)
      }
    }

    // 悬停细圈与点击扩散圈
    ctx!.strokeStyle = rgba(INK, 1)
    ctx!.lineWidth = 1
    for (const s of stars) {
      if (s.hot > 0.01) {
        ctx!.globalAlpha = 0.5 * s.hot * alpha
        ctx!.beginPath()
        ctx!.arc(s.x, s.y, 12 + 2 * s.hot, 0, TAU)
        ctx!.stroke()
      }
      if (burst && burst.index === s.index) {
        const t = clamp((real - burst.start) / 0.6, 0, 1)
        if (t < 1) {
          ctx!.globalAlpha = 0.8 * (1 - t) ** 1.5 * alpha
          ctx!.beginPath()
          ctx!.arc(s.x, s.y, 14 + 62 * easeOut(t), 0, TAU)
          ctx!.stroke()
        }
      }
    }
    ctx!.globalAlpha = 1
  }

  function render() {
    ctx!.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx!.clearRect(0, 0, vw, vh)
    if (alpha <= 0)
      return
    if (!dark) {
      renderInk()
      return
    }

    const still = reduce.matches
    const focus = stars.reduce((most, s) => Math.max(most, s.hot), 0)

    // 连线：从最新的一颗画向最旧的一颗，两头亮、中间淡；一道很慢的光沿着线流过
    ctx!.globalCompositeOperation = 'lighter'
    for (let k = 0; k < stars.length - 1; k++) {
      const a = stars[k]
      const b = stars[k + 1]
      const drawn = still ? 1 : easeInOut(clamp((real - 0.5 - k * 0.14) / 0.55, 0, 1))
      if (drawn <= 0)
        continue

      const x2 = a.x + (b.x - a.x) * drawn
      const y2 = a.y + (b.y - a.y) * drawn
      const near = Math.max(a.hot, b.hot)
      const strength = (0.78 + 0.22 * Math.sin(real * 0.7 - k * 0.75)) * (1 - 0.3 * focus * (1 - near)) * (1 + 1.3 * near)
      const line = ctx!.createLinearGradient(a.x, a.y, x2, y2)
      line.addColorStop(0, rgba(GOLD, Math.min(1, 0.46 * strength) * alpha))
      line.addColorStop(0.5, rgba(GOLD, Math.min(1, 0.24 * strength) * alpha))
      line.addColorStop(1, rgba(GOLD, Math.min(1, 0.46 * strength) * alpha))
      ctx!.strokeStyle = line
      ctx!.lineWidth = 1
      ctx!.beginPath()
      ctx!.moveTo(a.x, a.y)
      ctx!.lineTo(x2, y2)
      ctx!.stroke()

      if (near > 0.02) {
        // 被按住的星两侧的线，外加一层柔光
        ctx!.globalAlpha = 0.12 * near * alpha
        ctx!.strokeStyle = rgba(GOLD, 1)
        ctx!.lineWidth = 3.5
        ctx!.beginPath()
        ctx!.moveTo(a.x, a.y)
        ctx!.lineTo(x2, y2)
        ctx!.stroke()
        ctx!.globalAlpha = 1
      }

      // 一道光沿着整条星座从最新的一颗流向最旧的一颗：像时间往后走
      const head = still ? -1 : (real * FLOW) % (stars.length + 5) - 1 - k
      const tail = Math.max(0, head - 0.7)
      if (drawn >= 1 && head > 0 && head < 1 + 0.7 && head > tail) {
        const to = Math.min(1, head)
        const from = (x: number, y: number) => [a.x + (b.x - a.x) * x, a.y + (b.y - a.y) * x]
        const [tx, ty] = from(tail, tail)
        const [hx, hy] = from(to, to)
        const comet = ctx!.createLinearGradient(tx, ty, hx, hy)
        comet.addColorStop(0, rgba(GOLD, 0))
        comet.addColorStop(1, rgba(WARM, 0.85 * alpha))
        ctx!.strokeStyle = comet
        ctx!.lineWidth = 1.4
        ctx!.beginPath()
        ctx!.moveTo(tx, ty)
        ctx!.lineTo(hx, hy)
        ctx!.stroke()
      }

      if (drawn < 1) {
        // 正在画的线，线头带着一点光
        const tip = ctx!.createRadialGradient(x2, y2, 0, x2, y2, 7)
        tip.addColorStop(0, rgba(WARM, 0.9 * alpha))
        tip.addColorStop(1, rgba(GOLD, 0))
        ctx!.fillStyle = tip
        ctx!.fillRect(x2 - 7, y2 - 7, 14, 14)
      }
    }

    // 星：越新的越亮、越大。光晕和星核一起明暗，星芒只在亮起来时才伸出来
    for (const s of stars) {
      const appear = still ? 1 : easeOut(clamp((real - 0.1 - s.index * 0.09) / 0.8, 0, 1))
      if (appear <= 0)
        continue

      const flaring = burst && burst.index === s.index
      const flare = flaring ? 1 - clamp((real - burst!.start) / 0.6, 0, 1) : 0
      // 偶尔迸一下：很短的一下亮，星芒跟着伸长
      const beat = ((real / s.spark + s.sparkAt) % 1) / 0.09
      const spark = still || beat >= 1 ? 0 : Math.sin(beat * Math.PI)
      const size = 150 * (1 - 0.04 * s.index) * (narrow ? 0.8 : 1)
        * (0.8 + 0.2 * s.glow) * (0.4 + 0.6 * appear) * (1 + 0.25 * s.hot + 0.5 * flare)

      ctx!.globalAlpha = alpha * appear * Math.min(1, (s.glow + 0.35 * spark) ** 1.4)
      ctx!.drawImage(glow, s.x - size / 2, s.y - size / 2, size, size)

      const reach = size * (1 + 0.35 * s.hot + 0.5 * spark + 0.9 * flare)
      ctx!.globalAlpha = alpha * appear * Math.min(1, (s.glow + 0.6 * spark) ** 2.4)
      ctx!.drawImage(rays, s.x - reach / 2, s.y - reach / 2, reach, reach)
    }
    ctx!.globalAlpha = 1
    ctx!.globalCompositeOperation = 'source-over'

    // 被按住的星外面一圈细线；点下去时放出一圈光
    ctx!.strokeStyle = rgba(GOLD, 1)
    ctx!.lineWidth = 1
    for (const s of stars) {
      if (s.hot > 0.01) {
        ctx!.globalAlpha = 0.5 * s.hot * alpha
        ctx!.beginPath()
        ctx!.arc(s.x, s.y, 12 + 2 * s.hot, 0, TAU)
        ctx!.stroke()
      }
      if (burst && burst.index === s.index) {
        const t = clamp((real - burst.start) / 0.6, 0, 1)
        if (t < 1) {
          ctx!.globalAlpha = 0.8 * (1 - t) ** 1.5 * alpha
          ctx!.beginPath()
          ctx!.arc(s.x, s.y, 14 + 62 * easeOut(t), 0, TAU)
          ctx!.stroke()
        }
      }
    }
    ctx!.globalAlpha = 1
  }

  function tick(now: number) {
    raf = 0
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0
    last = now
    real += dt
    const targetAlpha = shown() ? 1 : 0
    alpha += (targetAlpha - alpha) * (1 - Math.exp(-dt * 3.5))
    if (Math.abs(targetAlpha - alpha) < 0.004)
      alpha = targetAlpha

    const targetSpread = dark ? 0 : 1
    spread += (targetSpread - spread) * (1 - Math.exp(-dt * 4))
    if (Math.abs(targetSpread - spread) < 0.002)
      spread = targetSpread

    advance(dt)
    render()

    // 不在显示条件且淡出之后才停止
    if (shown() || alpha > 0)
      raf = requestAnimationFrame(tick)
    else
      last = 0
  }

  function run() {
    if (!raf && !reduce.matches) {
      last = 0
      raf = requestAnimationFrame(tick)
    }
  }

  /** 「减少动态效果」：不转、不闪，画一帧静止的星座；悬停和点击时重画。 */
  function still() {
    real = 100
    alpha = shown() ? 1 : 0
    spread = dark ? 0 : 1
    for (const s of stars) {
      s.glow = held(s) ? 1.2 : 0.85
      s.hot = held(s) ? 1 : 0
    }
    advance(0)
    render()
  }

  /** 标题放在星的哪一侧：先朝外，再朝里，再上下；不能出窗口，也不能压到头像和简介。 */
  function placeLabel(s: Star) {
    const vw = window.innerWidth
    const vh = window.innerHeight
    const w = s.label.offsetWidth
    const h = s.label.offsetHeight

    // 窄屏上底部那行提示不参与避让：标题亮出来时它会暂时隐去
    const avoid = [...document.querySelectorAll('.profile > *')]
      .map(element => element.getBoundingClientRect())
      .map(rect => ({ left: rect.left - 12, right: rect.right + 12, top: rect.top - 12, bottom: rect.bottom + 12 }))

    type Box = [number, number]
    // 左右两侧：标题第一行和星齐平
    const half = Number.parseFloat(window.getComputedStyle(s.label).lineHeight) / 2 || 12
    const box = (side: string): Box => {
      if (side === 'right')
        return [s.x + GAP, s.y - half]
      if (side === 'left')
        return [s.x - GAP - w, s.y - half]
      const x = clamp(s.x - w / 2, EDGE, vw - w - EDGE)
      return side === 'above' ? [x, s.y - GAP + 10 - h] : [x, s.y + GAP - 10]
    }
    const fits = ([x, y]: Box) => x >= EDGE && y >= EDGE && x + w <= vw - EDGE && y + h <= vh - EDGE
    const clear = ([x, y]: Box) =>
      avoid.every(rect => x + w < rect.left || x > rect.right || y + h < rect.top || y > rect.bottom)

    const outward = s.x > vw / 2 ? 'right' : 'left'
    const sides = [outward, outward === 'right' ? 'left' : 'right', 'above', 'below']
    const side = sides.find(name => fits(box(name)) && clear(box(name)))
      ?? sides.find(name => fits(box(name)))
      ?? 'above'
    const [x, y] = box(side)

    // 标题是链接的子元素，跟着星一起走；这里算的是它相对星中心的偏移
    s.label.dataset.side = side
    s.label.style.left = `${s.link.offsetWidth / 2 + (x - s.x)}px`
    s.label.style.top = `${s.link.offsetHeight / 2 + (y - s.y)}px`
  }

  /** 标题的显隐由这个类决定，不靠浏览器的 :hover，这样鼠标、键盘、触屏走的是同一条路 */
  function hold(s: Star) {
    s.el.classList.toggle('is-held', held(s))
    if (held(s))
      placeLabel(s)
    if (reduce.matches)
      still()
  }

  function disarm() {
    for (const s of stars) {
      s.armed = false
      hold(s)
    }
    if (reduce.matches)
      still()
  }

  for (const s of stars) {
    s.link.addEventListener('pointerenter', (event) => {
      if (event.pointerType === 'touch')
        return
      s.hover = true
      hold(s)
    }, { signal })
    s.link.addEventListener('pointerleave', (event) => {
      if (event.pointerType === 'touch')
        return
      s.hover = false
      hold(s)
    }, { signal })
    s.link.addEventListener('focus', () => {
      s.focus = s.link.matches(':focus-visible')
      hold(s)
    }, { signal })
    s.link.addEventListener('blur', () => {
      s.focus = false
      hold(s)
    }, { signal })
  }

  root.addEventListener('click', (event) => {
    const target = event.target as Element | null
    const link = target?.closest<HTMLAnchorElement>('.beacon__link')
    if (!link || event.defaultPrevented || event.button !== 0)
      return
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return
    event.preventDefault()

    const s = stars.find(item => item.link === link)
    if (!s)
      return

    // 触屏没有悬停：第一下先停住并亮出标题，再点一下才进入
    if ((event as PointerEvent).pointerType === 'touch' && !s.armed) {
      disarm()
      s.armed = true
      hold(s)
      return
    }
    disarm()

    if (reduce.matches) {
      navigate(link.href)
      return
    }

    // 标题会飞到文章页的标题位置
    s.label.style.viewTransitionName = 'post-title'
    burst = { index: s.index, start: real }
    window.setTimeout(() => navigate(link.href), BURST_MS)
  }, { signal })

  document.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'touch' || !stars.some(s => s.armed))
      return
    if (!(event.target as Element | null)?.closest('.beacon'))
      disarm()
  }, { signal })

  let timer = 0
  window.addEventListener('resize', () => {
    window.clearTimeout(timer)
    timer = window.setTimeout(() => {
      resize()
      if (reduce.matches)
        still()
    }, 120)
  }, { signal })

  window.addEventListener('theme-change', () => {
    dark = document.documentElement.classList.contains('dark')
    if (document.documentElement.classList.contains('theme-vt')) {
      // 主题切换是一圈圆形揭幕：截图里就要是新主题下最终的位置，揭幕结束后才不会跳
      alpha = shown() ? 1 : 0
      spread = dark ? 0 : 1
      advance(0)
      render()
    }
    if (reduce.matches)
      still()
    else
      run()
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

  resize()
  if (shown())
    alpha = 1
  if (reduce.matches)
    still()
  else
    run()

  // 字体加载完，简介的宽度可能变，再摆一次
  document.fonts?.ready.then(() => {
    if (signal.aborted)
      return
    layout()
    if (reduce.matches)
      still()
  })
}

document.addEventListener('astro:page-load', init)
init()
