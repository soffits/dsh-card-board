import { ID_PATTERN } from './schema.js'

export const MAX_ARRANGED = 200

export function parseArrangement(value) {
  if (typeof value !== 'object' || value === null) return undefined
  const lists = []
  for (const key of ['pinned', 'order']) {
    const list = value[key]
    if (!Array.isArray(list) || list.length > MAX_ARRANGED || !list.every(id => typeof id === 'string' && ID_PATTERN.test(id))) return undefined
    lists.push(list)
  }
  const [pinned, order] = lists
  if (new Set([...pinned, ...order]).size !== pinned.length + order.length) return undefined
  return { pinned, order }
}

export function arranged(ids, arrangement) {
  if (arrangement === undefined) return { pinned: [], order: [...ids] }
  const present = new Set(ids)
  const pinned = arrangement.pinned.filter(id => present.has(id))
  const taken = new Set(pinned)
  const order = arrangement.order.filter(id => present.has(id) && !taken.has(id))
  const placed = new Set(order)
  ids.forEach((id, i) => {
    if (taken.has(id) || placed.has(id)) return
    let after = -1
    for (let before = i - 1; before >= 0 && after < 0; before--) after = order.indexOf(ids[before])
    order.splice(after + 1, 0, id)
  })
  return { pinned, order }
}

export const sequenceOf = ({ pinned, order }) => [...pinned, ...order]

export function visibleOrder(state, raised) {
  const all = sequenceOf(state)
  return [...all.filter(id => raised.has(id)), ...all.filter(id => !raised.has(id))]
}

export function pinCard({ pinned, order }, id) {
  return { pinned: [...pinned.filter(p => p !== id), id], order: order.filter(o => o !== id) }
}

export function unpinCard({ pinned, order }, id) {
  return { pinned: pinned.filter(p => p !== id), order: [id, ...order.filter(o => o !== id)] }
}

export function shiftCard({ pinned, order }, id, delta) {
  const shift = list => {
    const from = list.indexOf(id)
    const to = from + delta
    if (from < 0 || to < 0 || to >= list.length) return list
    const next = [...list]
    next.splice(from, 1)
    next.splice(to, 0, id)
    return next
  }
  return { pinned: shift(pinned), order: shift(order) }
}

export function canShift({ pinned, order }, id, delta) {
  const list = pinned.includes(id) ? pinned : order
  const to = list.indexOf(id) + delta
  return list.includes(id) && to >= 0 && to < list.length
}

export function dropCard(state, id, target, after) {
  if (id === target) return state
  const wasPinned = state.pinned.includes(id)
  const rest = sequenceOf(state).filter(card => card !== id)
  const pinsLeft = state.pinned.filter(card => card !== id).length
  const at = rest.indexOf(target) + (after ? 1 : 0)
  if (at < 0 || rest.indexOf(target) < 0) return state
  const next = [...rest.slice(0, at), id, ...rest.slice(at)]
  const pinCount = at < pinsLeft ? pinsLeft + 1 : at > pinsLeft ? pinsLeft : pinsLeft + (wasPinned ? 1 : 0)
  return { pinned: next.slice(0, pinCount), order: next.slice(pinCount) }
}

const at = (time, fallback) => (time === undefined ? fallback : Date.parse(time))

export function isRaised(raise, now) {
  return raise !== undefined && at(raise.from, -Infinity) <= now && now < at(raise.until, Infinity)
}

export function nextRaiseChange(raises, now) {
  const times = raises.flatMap(raise => [at(raise?.from, NaN), at(raise?.until, NaN)]).filter(time => time > now)
  return times.length > 0 ? Math.min(...times) : undefined
}
