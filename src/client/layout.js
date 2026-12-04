export const DEFAULT_SIZE = { summary: 'wide', countdown: 'large', timeline: 'wide', stat: 'small' }
const SPAN = { 6: { small: 2, medium: 3, large: 4, wide: 6 }, 2: { small: 1, medium: 1, large: 2, wide: 2 }, 1: {} }
export const ROW = 4
export const GAP = 14

export function spanOf(type, size, tracks) {
  const chosen = type === 'summary' ? 'wide' : size ?? DEFAULT_SIZE[type] ?? 'medium'
  return SPAN[tracks]?.[chosen] ?? 1
}

export const LIST_ROWS = 6

export function shownRows(rows, open, limit, live) {
  if (open || rows.length <= limit + 1) return rows
  return rows.filter((row, i) => i < limit || (row.key !== undefined && (live?.freshRows?.has(row.key) || live?.rows?.[row.key] > 0)))
}

export function dropAfter(rect, x, y, single) {
  const across = (x - (rect.left + rect.width / 2)) / Math.max(1, rect.width)
  const down = (y - (rect.top + rect.height / 2)) / Math.max(1, rect.height)
  return single || Math.abs(down) > Math.abs(across) ? down > 0 : across > 0
}
