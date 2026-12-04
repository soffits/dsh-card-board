export const doneOf = row => row?.actions?.find(action => action.kind === 'done' && action.label === undefined)

export const rowRef = (row, index) => row?.key ?? index

const keptId = row => row.key ?? doneOf(row)?.id

export function keepOf(row, index) {
  const done = doneOf(row)
  return done === undefined ? undefined : { id: keptId(row), index, row: { ...row, checked: true, actions: [done] } }
}

export function keepTicked(rows, kept = []) {
  const present = new Set(rows.map(keptId))
  const missing = kept.filter(entry => !present.has(entry.id)).sort((a, b) => a.index - b.index)
  if (missing.length === 0) return rows
  const merged = [...rows]
  for (const entry of missing) merged.splice(Math.min(entry.index, merged.length), 0, entry.row)
  return merged
}

export function doneState(row, latest) {
  const state = latest?.state
  const checked = state === 'undone' ? false : state === 'pending' || row.checked === true
  return { checked, undo: checked && latest?.undoable ? latest.press : undefined }
}

export const withKept = (kept = [], entry) => [...kept.filter(other => other.id !== entry.id), entry]
