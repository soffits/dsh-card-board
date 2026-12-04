import { parseArrangement } from './arrange.js'
import { createPersonStore } from './person-store.js'
import { ID_PATTERN } from './schema.js'

function clean(value) {
  if (typeof value?.boards !== 'object' || value.boards === null) return undefined
  const boards = {}
  for (const [board, arrangement] of Object.entries(value.boards)) {
    const parsed = ID_PATTERN.test(board) ? parseArrangement(arrangement) : undefined
    if (parsed) boards[board] = parsed
  }
  return { boards }
}

export function createArrangeStore(dir) {
  const store = createPersonStore(dir, () => ({ boards: {} }), clean)
  const listeners = new Set()
  const change = async (person, board, edit) => {
    await store.update(person, value => {
      const boards = { ...value.boards }
      edit(boards)
      return { boards }
    })
    for (const listener of [...listeners]) listener(person, board)
  }
  return {
    async get(person, board) {
      return (await store.read(person)).boards[board]
    },

    tag: store.tag,

    set: (person, board, arrangement) => change(person, board, boards => { boards[board] = arrangement }),

    reset: (person, board) => change(person, board, boards => { delete boards[board] }),

    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}
