/**
 * 首页头像上的节日小物件：按日期戴上，可以拖下来，松手后飞回头像上。
 *
 * 手感照着 game 项目里的小飞机（public/js/mascot.js）做：
 * 拖动超过 5px 才算拿起来，拿着时跟着手的速度歪一歪；
 * 松手后先顺着甩出去的方向滑一段，再从斜上方划一道弧落回原位，落下时轻轻晃两下；
 * 点一下（或用键盘按）会跳一跳。
 * 位置都用「相对戴着时的位置偏移多少」来算，所以页面滚动、窗口变了，终点都还在头像上。
 * 脚本只执行一次，每次进首页重新找元素、重新挂监听。
 */
import { activeFestival } from '../festivals'

/** 戴着时歪的角度，和 global.css 里 .festive 的 rotate 一致 */
const REST_TILT = -16
/** 预览用的开关记在这个标签页里 */
const PREVIEW_KEY = 'festival-preview'

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')

/** 网址里的 ?festival= 优先；none 表示不戴，auto 回到按日期 */
function pickFestival(): string | null {
  let preview: string | null = null
  try {
    const param = new URLSearchParams(location.search).get('festival')
    if (param === 'auto')
      sessionStorage.removeItem(PREVIEW_KEY)
    else if (param)
      sessionStorage.setItem(PREVIEW_KEY, param)
    preview = sessionStorage.getItem(PREVIEW_KEY)
  }
  catch {
    // 隐私模式等存储限制：只按日期
  }
  if (preview)
    return preview === 'none' ? null : preview
  return activeFestival()?.id ?? null
}

let controller: AbortController | null = null

function init() {
  controller?.abort()
  controller = null

  const id = pickFestival()
  const hat = id ? document.querySelector<HTMLButtonElement>(`.festive[data-festival="${id}"]`) : null
  if (!hat)
    return
  hat.hidden = false

  controller = new AbortController()
  const { signal } = controller

  /** 相对戴着时的位置偏移（px）、额外的歪斜角度、缩放 */
  let x = 0
  let y = 0
  let bank = 0
  let grip: { id: number, px: number, py: number, at: number, vx: number, vy: number } | null = null
  let dragged = false
  let frame = 0
  let hop: Animation | null = null

  function place(nx: number, ny: number, angle: number, scale: number) {
    x = nx
    y = ny
    bank = angle
    hat!.style.transform = `translate3d(${x}px,${y}px,0) rotate(${REST_TILT + bank}deg) scale(${scale})`
  }

  function landed() {
    frame = 0
    x = y = bank = 0
    hat!.classList.remove('is-airborne')
    hat!.style.removeProperty('transform')
  }

  /** 拿着时不让帽子出画：按它戴着时的中心换算出允许的偏移范围 */
  function bounds() {
    const r = hat!.getBoundingClientRect()
    const restX = r.left + r.width / 2 - x
    const restY = r.top + r.height / 2 - y
    return {
      minX: 30 - restX,
      maxX: window.innerWidth - 30 - restX,
      minY: 30 - restY,
      maxY: window.innerHeight - 30 - restY,
    }
  }

  function returnHome(vx = 0, vy = 0) {
    const fromX = x
    const fromY = y
    const fromBank = bank
    const distance = Math.hypot(fromX, fromY)
    const quiet = reduce.matches
    const duration = quiet ? 130 : clamp(530 + distance * 0.6, 550, 1040)
    const start = performance.now()

    // 三次贝塞尔：先沿着松手的速度滑一段，再从斜上方落回原位
    const box = bounds()
    const drift = Math.min(100, 210 / (Math.hypot(vx, vy) || 1))
    const leadX = clamp(fromX + vx * drift, box.minX, box.maxX)
    const leadY = clamp(fromY + vy * drift, box.minY, box.maxY)
    const bend = Math.min(128, distance * 0.38)
    const arcX = (fromX > 0 ? 1 : -1) * bend
    const arcY = -Math.min(96, bend)

    function tick(now: number) {
      const progress = clamp((now - start) / duration, 0, 1)
      if (progress >= 1) {
        landed()
        return
      }
      // 起步保留松手时的速度，到达时减到零
      const t = progress + progress * progress * (1 - progress)
      if (quiet) {
        place(fromX * (1 - t), fromY * (1 - t), 0, 1)
      }
      else {
        const u = 1 - t
        const curve = (a: number, b: number, c: number, d: number) =>
          u ** 3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t ** 3 * d
        // 最后三成时间里上下轻轻晃一下，像落回头上时弹了弹
        const settle = clamp((progress - 0.7) / 0.3, 0, 1)
        const bounce = Math.min(10, distance * 0.07) * Math.sin(settle * Math.PI * 2) * (1 - settle)
        const tilt = curve(fromBank, clamp(vx * 18, -35, 35), clamp(-fromX * 0.3, -60, 60), 0)
        place(
          curve(fromX, leadX, arcX, 0),
          curve(fromY, leadY, arcY, 0) + bounce,
          tilt,
          1 + 0.08 * u - 0.05 * Math.sin(Math.PI * t),
        )
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
  }

  hat.addEventListener('pointerdown', (event) => {
    if (grip || !event.isPrimary || event.button !== 0)
      return
    event.preventDefault()
    hat.setPointerCapture(event.pointerId)
    // 飞回去的半路被抓住，就从当前位置接着拿
    dragged = !!frame
    cancelAnimationFrame(frame)
    frame = 0
    grip = { id: event.pointerId, px: event.clientX, py: event.clientY, at: event.timeStamp, vx: 0, vy: 0 }
  }, { signal })

  hat.addEventListener('pointermove', (event) => {
    if (!grip || grip.id !== event.pointerId)
      return
    const dx = event.clientX - grip.px
    const dy = event.clientY - grip.py
    if (!dragged) {
      if (Math.hypot(dx, dy) < 5)
        return
      dragged = true
      hop?.cancel()
      hop = null
      hat.classList.add('is-airborne')
    }
    const dt = Math.max(8, event.timeStamp - grip.at)
    grip.vx = grip.vx * 0.4 + (dx / dt) * 0.6
    grip.vy = grip.vy * 0.4 + (dy / dt) * 0.6
    grip.at = event.timeStamp
    grip.px = event.clientX
    grip.py = event.clientY
    const box = bounds()
    const quiet = reduce.matches
    place(
      clamp(x + dx, box.minX, box.maxX),
      clamp(y + dy, box.minY, box.maxY),
      quiet ? 0 : clamp(grip.vx * 12, -22, 22),
      quiet ? 1 : 1.08,
    )
  }, { signal })

  function release(event: PointerEvent | FocusEvent) {
    if (!grip || ('pointerId' in event && event.pointerId !== grip.id))
      return
    const { id, at, vx, vy } = grip
    grip = null
    if (hat!.hasPointerCapture(id))
      hat!.releasePointerCapture(id)
    if (!dragged)
      return
    // 松手前停了一会儿就不带惯性
    const momentum = event.type === 'pointerup' ? clamp(1 - (event.timeStamp - at) / 100, 0, 1) : 0
    returnHome(vx * momentum, vy * momentum)
  }

  hat.addEventListener('pointerup', release, { signal })
  hat.addEventListener('pointercancel', release, { signal })
  hat.addEventListener('lostpointercapture', release, { signal })
  window.addEventListener('blur', release, { signal })

  hat.addEventListener('click', (event) => {
    // 拖完松手时浏览器可能补一次 click；键盘按下的 click 始终算
    if ((dragged && event.detail) || hop || grip || frame) {
      dragged = false
      return
    }
    dragged = false
    if (reduce.matches)
      return
    const tilt = (deg: number) => `rotate(${REST_TILT + deg}deg)`
    hop = hat.animate([
      { transform: tilt(0) },
      { transform: `translateY(-18px) ${tilt(-14)} scale(1.06)`, offset: 0.35 },
      { transform: `${tilt(6)} scale(0.97)`, offset: 0.7 },
      { transform: tilt(0) },
    ], { duration: 620, easing: 'cubic-bezier(.34,1.56,.64,1)' })
    hop.onfinish = () => {
      hop = null
    }
  }, { signal })

  // 离开首页时停下，别在新页面上接着跑
  document.addEventListener('astro:before-swap', () => {
    cancelAnimationFrame(frame)
    hop?.cancel()
    controller?.abort()
    controller = null
  }, { signal })
}

document.addEventListener('astro:page-load', init)
