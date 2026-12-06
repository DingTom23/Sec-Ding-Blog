/**
 * 生成白天书页用的纸纹：一张可以无缝平铺的小图。
 *
 * 只用 Node 自带的 zlib 直接写 PNG，不依赖别的库。
 * 图里只有「比纸深」和「比纸浅」两种半透明像素：细颗粒、几根纸纤维、零星的小斑点。
 * 大块的深浅不匀（发黄、边缘变深）交给样式里的渐变，不放进这张图，否则平铺时能看出重复。
 *
 * 用法：node scripts/gen-paper.mjs
 */
import { writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'

const SIZE = 256

/** 可复现的伪随机数：每次生成的纸纹一模一样 */
function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const rand = mulberry32(20261206)
const gauss = () => {
  let u = 0
  while (u === 0) u = rand()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand())
}

/** 正数表示比纸浅，负数表示比纸深 */
const field = new Float32Array(SIZE * SIZE)

// 细颗粒
for (let i = 0; i < field.length; i++)
  field[i] = gauss() * 0.55

/** 往 (x, y) 处加一点值，四边环绕，所以平铺时没有接缝 */
function splat(x, y, value) {
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const fx = x - x0
  const fy = y - y0
  const wrap = (n) => ((n % SIZE) + SIZE) % SIZE
  field[wrap(y0) * SIZE + wrap(x0)] += value * (1 - fx) * (1 - fy)
  field[wrap(y0) * SIZE + wrap(x0 + 1)] += value * fx * (1 - fy)
  field[wrap(y0 + 1) * SIZE + wrap(x0)] += value * (1 - fx) * fy
  field[wrap(y0 + 1) * SIZE + wrap(x0 + 1)] += value * fx * fy
}

/** 一根纸纤维：短短的弧线，两头淡 */
function fiber(x, y, angle, length, bend, strength) {
  const steps = Math.ceil(length * 2)
  for (let s = 0; s <= steps; s++) {
    const t = s / steps
    splat(x, y, strength * Math.sin(Math.PI * t))
    x += Math.cos(angle) * 0.5
    y += Math.sin(angle) * 0.5
    angle += bend / steps
  }
}

for (let i = 0; i < 56; i++) {
  const dark = rand() < 0.55
  fiber(
    rand() * SIZE,
    rand() * SIZE,
    rand() * Math.PI * 2,
    5 + rand() * 13,
    (rand() - 0.5) * 1.6,
    (dark ? -1 : 1) * (0.7 + rand() * 0.9),
  )
}

// 零星的小斑点
for (let i = 0; i < 24; i++) {
  const x = rand() * SIZE
  const y = rand() * SIZE
  const size = rand() < 0.2 ? 1.4 : 0.5
  splat(x, y, -1.7)
  if (size > 1) {
    splat(x + 1, y, -0.85)
    splat(x, y + 1, -0.85)
    splat(x + 1, y + 1, -0.45)
  }
}

// 写成 RGBA：深的地方是带一点暖的墨色，浅的地方是米白
const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE)
for (let y = 0; y < SIZE; y++) {
  const row = y * (SIZE * 4 + 1)
  raw[row] = 0
  for (let x = 0; x < SIZE; x++) {
    const v = field[y * SIZE + x]
    const [r, g, b, a] = v < 0
      ? [46, 30, 12, Math.min(1, -v * 0.085)]
      : [255, 250, 232, Math.min(1, v * 0.11)]
    const p = row + 1 + x * 4
    raw[p] = r
    raw[p + 1] = g
    raw[p + 2] = b
    raw[p + 3] = Math.round(a * 255)
  }
}

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++)
    c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

function crc32(buffer) {
  let c = 0xFFFFFFFF
  for (const byte of buffer)
    c = crcTable[(c ^ byte) & 0xFF] ^ (c >>> 8)
  return (c ^ 0xFFFFFFFF) >>> 0
}

function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, crc])
}

const header = Buffer.alloc(13)
header.writeUInt32BE(SIZE, 0)
header.writeUInt32BE(SIZE, 4)
header[8] = 8 // 每个通道 8 位
header[9] = 6 // RGBA

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
  chunk('IHDR', header),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
])

const out = new URL('../public/paper.png', import.meta.url)
writeFileSync(out, png)
console.log(`paper.png  ${SIZE}×${SIZE}  ${(png.length / 1024).toFixed(1)} KB`)
