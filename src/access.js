import { personKey } from '@soffits/dsh-plugin-sdk/host'

export function maySeeCard(viewer, board, card) {
  if (viewer.mode === 'owner') return true
  const only = board?.cardViewers?.[card]
  if (only === undefined) return true
  return viewer.person !== undefined && only.some(person => personKey(person) === viewer.person)
}

export function maySee(viewer, board) {
  if (viewer.mode === 'owner') return true
  if (viewer.person === undefined || board === undefined) return false
  return (board.viewers ?? []).some(person => personKey(person) === viewer.person)
}

export function mayAct(viewer, board) {
  if (viewer.mode === 'owner') return true
  if (!maySee(viewer, board)) return false
  return (board.actors ?? board.viewers ?? []).some(person => personKey(person) === viewer.person)
}

export function withoutActions(card) {
  const trimmed = holder => {
    const { actions, ...rest } = holder
    const kept = (actions ?? []).filter(action => action.kind === 'link')
    if (Array.isArray(rest.detail?.actions)) rest.detail = trimmed(rest.detail)
    return kept.length > 0 ? { ...rest, actions: kept } : rest
  }
  const rows = card.data?.rows
  const result = trimmed(card)
  return Array.isArray(rows) ? { ...result, data: { ...card.data, rows: rows.map(trimmed) } } : result
}
