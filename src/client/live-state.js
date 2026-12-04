const EMPTY = Object.freeze({ wash: 0, rows: Object.freeze({}), fresh: false, freshRows: new Set() })

export const liveOf = (live, id) => live[id] ?? EMPTY

export function nextLive(before, after, live) {
  const old = new Map((before?.cards ?? []).map(entry => [entry.id, entry]))
  const next = {}
  for (const entry of after.cards) {
    const was = old.get(entry.id)
    const state = liveOf(live, entry.id)
    let { wash, rows } = state
    if (before !== null && entry.version !== undefined && was?.version !== entry.version) {
      const changed = was === undefined ? [] : Object.keys(entry.rows ?? {}).filter(key => was.rows?.[key] !== entry.rows[key])
      if (changed.length > 0) rows = { ...rows, ...Object.fromEntries(changed.map(key => [key, (rows[key] ?? 0) + 1])) }
      else wash += 1
    }
    const freshRows = entry.fresh?.rows?.length ? new Set([...state.freshRows, ...entry.fresh.rows]) : state.freshRows
    next[entry.id] = { wash, rows, fresh: state.fresh || entry.fresh?.card === true, freshRows }
  }
  return next
}

export function withCard(board, id, entry) {
  if (entry === null) return { ...board, cards: board.cards.filter(card => card.id !== id) }
  const present = board.cards.some(card => card.id === id)
  return { ...board, cards: present ? board.cards.map(card => (card.id === id ? entry : card)) : [...board.cards, entry] }
}

export function seenReport(board) {
  const cards = {}
  for (const entry of board.cards) if (entry.version !== undefined) cards[entry.id] = entry.rows ? { v: entry.version, rows: entry.rows } : { v: entry.version }
  return { board: board.id, cards }
}
