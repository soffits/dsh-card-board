import { watch as fsWatch } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'

const MAX_FILES = 5000
const NOISE = [/^\./, /~$/, /\.(tmp|swp|swx|lock)$/, /-(wal|shm|journal)$/]

const isNoise = name => NOISE.some(pattern => pattern.test(name))

async function collect(path, into, depth = 0) {
  if (into.size >= MAX_FILES) return
  const info = await stat(path).catch(() => undefined)
  if (info === undefined) return
  if (info.isFile()) {
    into.set(path, `${info.size}:${info.mtimeMs}`)
    return
  }
  if (!info.isDirectory() || depth > 6) return
  const names = await readdir(path).catch(() => [])
  for (const name of names.sort()) if (!isNoise(name)) await collect(join(path, name), into, depth + 1)
}

export async function signature(paths) {
  const files = new Map()
  for (const path of paths) {
    const before = files.size
    await collect(path, files)
    if (files.size === before) files.set(path, '-')
  }
  return [...files].map(([path, state]) => `${path}\0${state}`).join('\n')
}

export function watchPaths(paths, onChange, { pollMs = 10_000, settleMs = 150 } = {}) {
  let last
  let timer
  let stopped = false
  const watchers = []
  const check = async () => {
    const now = await signature(paths)
    if (stopped) return
    if (last !== undefined && now !== last) onChange()
    last = now
  }
  const soon = () => {
    clearTimeout(timer)
    timer = setTimeout(() => { check().catch(() => {}) }, settleMs)
  }
  const folders = new Set()
  for (const path of paths) folders.add(path).add(dirname(path))
  for (const folder of folders) {
    try {
      watchers.push(fsWatch(folder, { persistent: false }, soon).on('error', () => {}))
    } catch {
    }
  }
  const poll = setInterval(() => { check().catch(() => {}) }, pollMs)
  poll.unref?.()
  check().catch(() => {})
  return () => {
    stopped = true
    clearTimeout(timer)
    clearInterval(poll)
    for (const watcher of watchers) watcher.close()
  }
}
