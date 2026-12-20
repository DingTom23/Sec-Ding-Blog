/**
 * 节日装饰。到了日子，首页头像上会戴上对应的小物件，可以拖下来，松手会飞回去。
 *
 * 日期在访客的浏览器里按当地时间判断：到日子自动出现、过了自动摘掉，不用重新发布。
 * - from / to 写 'MM-DD' 表示每年都一样；跨年的范围（如 12-15 到 01-01）直接写就行。
 * - 农历节日每年的公历日期不同，写成 'YYYY-MM-DD'，同一个节日可以列好几条（每年一条）。
 * - 新的节日要在 src/components/Festive.astro 里加上对应的画。
 *
 * 预览：网址后面加 ?festival=xmas 戴上，?festival=none 摘掉；在这个标签页里一直有效，
 * 加 ?festival=auto 回到按日期判断。
 */

export interface Festival {
  /** 和 Festive.astro 里 data-festival 对应 */
  id: string
  name: string
  from: string
  to: string
}

export const FESTIVALS: Festival[] = [
  { id: 'xmas', name: '圣诞', from: '12-15', to: '01-01' },
]

const pad = (n: number) => String(n).padStart(2, '0')

function inRange(festival: Festival, date: Date): boolean {
  const md = `${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
  const ymd = `${date.getFullYear()}-${md}`
  const yearly = festival.from.length === 5
  const today = yearly ? md : ymd
  return festival.from <= festival.to
    ? festival.from <= today && today <= festival.to
    // 跨年：12-15 到 01-01
    : today >= festival.from || today <= festival.to
}

/** 今天该戴哪一个；没有就返回 undefined */
export function activeFestival(date = new Date()): Festival | undefined {
  return FESTIVALS.find(festival => inRange(festival, date))
}
