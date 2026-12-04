import { doneOf } from './ticks.js'

const MAX_ACTIONS = 6

export function rowButtons(row, cardAsk) {
  const own = row.actions ?? []
  if (row.ask === false || cardAsk === false) return own
  if (own.some(action => action.kind === 'chat') || own.length >= MAX_ACTIONS) return own
  return [...own, { kind: 'chat', id: '_ask' }]
}

export function openedButtons(row, cardAsk) {
  const done = doneOf(row)
  return [...(row.detail?.actions ?? []), ...rowButtons(row, cardAsk).filter(action => action !== done)]
}
