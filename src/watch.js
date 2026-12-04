import { watch as fsWatch } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { ID_PATTERN } from './schema.js'

async function snapshot(dir) {
  const files = new Map()
  const add = async (name, path) => {
    const info = await stat(path).catch(() => undefined)
    if (info?.isFile()) files.set(name, `${info.size}:${info.mtimeMs}`)
  }
  await add('board.json', join(dir, 'board.json'))
  const names = await readdir(join(dir, 'cards')).catch(() => [])
  for (const name of names) if (name.endsWith('.json') && ID_PATTERN.test(name.slice(0, -5))) await add(name, join(dir, 'cards', name))
  return files
}

export function changes(before, after) {
  const names = new Set([...before.keys(), ...after.keys()])
  const events = []
  for (const name of [...names].sort()) {
    if (before.get(name) === after.get(name)) continue
    events.push(name === 'board.json' ? { type: 'board' } : { type: 'card', id: name.slice(0, -5) })
  }
  return events
}

export function createWatches({ pollMs = 10_000, settleMs = 120, warn = () => {} } = {}) {
  const boards = new Map()

  function open(dir) {
    const entry = { listeners: new Set(), files: null, watchers: [], timer: null, poll: null, scanning: null }
    const scan = async () => {
      if (entry.scanning) { entry.again = true; return entry.scanning }
      entry.scanning = (async () => {
        do {
          entry.again = false
          const files = await snapshot(dir)
          const events = entry.files === null ? [] : changes(entry.files, files)
          entry.files = files
          for (const event of events)
            for (const listener of entry.listeners)
              Promise.resolve().then(() => listener(event)).catch(error => warn(`a change listener failed: ${error.message}`))
        } while (entry.again)
      })().finally(() => { entry.scanning = null })
      return entry.scanning
    }
    const soon = () => {
      clearTimeout(entry.timer)
      entry.timer = setTimeout(scan, settleMs)
    }
    for (const path of [dir, join(dir, 'cards')]) {
      try {
        entry.watchers.push(fsWatch(path, { persistent: false }, soon).on('error', () => {}))
      } catch {
      }
    }
    entry.poll = setInterval(scan, pollMs)
    entry.poll.unref?.()
    entry.ready = scan()
    entry.close = () => {
      clearTimeout(entry.timer)
      clearInterval(entry.poll)
      for (const watcher of entry.watchers) watcher.close()
    }
    return entry
  }

  return {
    async watch(dir, listener) {
      let entry = boards.get(dir)
      if (entry === undefined) {
        entry = open(dir)
        boards.set(dir, entry)
      }
      entry.listeners.add(listener)
      await entry.ready
      return () => {
        entry.listeners.delete(listener)
        if (entry.listeners.size === 0 && boards.get(dir) === entry) {
          entry.close()
          boards.delete(dir)
        }
      }
    },

    close() {
      for (const entry of boards.values()) entry.close()
      boards.clear()
    },
  }
}
