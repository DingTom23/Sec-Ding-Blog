import { writeFileSync } from 'node:fs'

// deterministic PRNG so the sky is stable across builds
let seed = 0x5eed1e
const rnd = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0
  return seed / 0x100000000
}
const between = (a, b) => a + rnd() * (b - a)
const pick = arr => arr[Math.floor(rnd() * arr.length)]

const WARM = '#efe7d4'
const COOL = '#c8d6e6'
const PALE = '#f6f1e6'

function starSvg({ size, count, rMin, rMax, oMin, oMax, flare = 0, inset = 24, colors }) {
  const out = []
  for (let i = 0; i < count; i++) {
    const x = +between(inset, size - inset).toFixed(2)
    const y = +between(inset, size - inset).toFixed(2)
    const r = +between(rMin, rMax).toFixed(2)
    const o = +between(oMin, oMax).toFixed(3)
    const c = pick(colors)
    out.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" opacity="${o}"/>`)
    if (flare && rnd() < flare) {
      const len = +(r * between(3.2, 6.5)).toFixed(2)
      const sw = +(r * 0.28).toFixed(2)
      out.push(
        `<g stroke="${c}" stroke-width="${sw}" opacity="${(o * 0.55).toFixed(3)}" stroke-linecap="round">`
        + `<line x1="${x - len}" y1="${y}" x2="${x + len}" y2="${y}"/>`
        + `<line x1="${x}" y1="${y - len}" x2="${x}" y2="${y + len}"/></g>`,
      )
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" fill="none">\n${out.join('\n')}\n</svg>\n`
}

// far field: dense, faint, small
writeFileSync('public/stars-far.svg', starSvg({
  size: 420, count: 110, rMin: 0.28, rMax: 0.85, oMin: 0.12, oMax: 0.42,
  colors: [WARM, COOL, PALE], inset: 18,
}))

// near field: sparse, brighter, a few four-point flares
writeFileSync('public/stars-near.svg', starSvg({
  size: 900, count: 34, rMin: 0.7, rMax: 1.5, oMin: 0.4, oMax: 0.9,
  flare: 0.42, colors: [WARM, PALE, COOL], inset: 30,
}))

// light mode: an engraved star chart on vellum
function chart() {
  const size = 780
  const pts = []
  for (let i = 0; i < 64; i++)
    pts.push([+between(30, size - 30).toFixed(1), +between(30, size - 30).toFixed(1)])
  const dots = pts.map(([x, y], i) => {
    const r = +between(0.45, 1.05).toFixed(2)
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="#6b5a42" opacity="${between(0.07, 0.16).toFixed(3)}"/>${i % 9 === 0 ? `<circle cx="${x}" cy="${y}" r="${between(5, 11).toFixed(1)}" stroke="#6b5a42" stroke-width="0.5" opacity="0.07" fill="none"/>` : ''}`
  })
  const lines = []
  for (let k = 0; k < 5; k++) {
    const a = pts[Math.floor(rnd() * pts.length)]
    const b = pts.reduce((best, p) => {
      const d = (p[0] - a[0]) ** 2 + (p[1] - a[1]) ** 2
      return d < best[0] && d > 3600 ? [d, p] : best
    }, [Infinity, a])[1]
    if (b !== a)
      lines.push(`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#6b5a42" stroke-width="0.5" opacity="0.09"/>`)
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" fill="none">\n${lines.join('\n')}\n${dots.join('\n')}\n</svg>\n`
}
writeFileSync('public/starchart.svg', chart())

// paper grain
writeFileSync('public/paper-grain.svg', `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="220">
<filter id="g"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="3" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter>
<rect width="220" height="220" filter="url(#g)" opacity="0.07"/>
</svg>
`)
console.log('ok')
