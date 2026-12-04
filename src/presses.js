import { randomUUID } from 'node:crypto'
import { appendFile, mkdir, open } from 'node:fs/promises'
import { dirname } from 'node:path'
import { UNDO_KIND } from './schema.js'

const KEEP_MS = 24 * 3600 * 1000
const TAIL_BYTES = 1024 * 1024
const DOUBLE_TAP_MS = 3000

async function readTail(path) {
  let handle
  try {
    handle = await open(path, 'r')
  } catch {
    return []
  }
  try {
    const { size } = await handle.stat()
    const length = Math.min(size, TAIL_BYTES)
    const buffer = Buffer.alloc(length)
    await handle.read(buffer, 0, length, size - length)
    const lines = buffer.toString('utf8').split('\n')
    if (size > length) lines.shift()
    const since = Date.now() - KEEP_MS
    return lines.flatMap(line => {
      try {
        const event = JSON.parse(line)
        return Date.parse(event.at) >= since ? [event] : []
      } catch {
        return []
      }
    })
  } finally {
    await handle.close()
  }
}

export function createPresses({ logPath, publisher, notify = () => {}, timeoutSeconds, warn = () => {}, now = Date.now }) {
  let recent
  const acks = new Map()
  const running = new Set()
  const loaded = readTail(logPath).then(records => {
    recent = records.filter(record => record.ack === undefined)
    for (const record of records) if (record.ack !== undefined) acks.set(record.ack, record)
  }, error => {
    warn(`action log ${logPath} unreadable, starting without recent presses: ${error.message}`)
    recent = []
  })

  async function list() {
    await loaded
    const since = now() - KEEP_MS
    recent = recent.filter(event => Date.parse(event.at) >= since)
    for (const [id, ack] of acks) if (Date.parse(ack.at) < since) acks.delete(id)
    return recent
  }

  async function append(record) {
    await mkdir(dirname(logPath), { recursive: true })
    await appendFile(logPath, `${JSON.stringify(record)}\n`, { mode: 0o600 })
  }

  async function press({ action, person, user, board, card, row, payload }) {
    const events = await list()
    const at = now()
    const twin = events.find(event => event.action !== UNDO_KIND && !events.some(later => later.undoes === event.press) && event.id === action.id && event.person === person && event.source.board === board && event.source.card === card && event.source.row === row && at - Date.parse(event.at) < DOUBLE_TAP_MS)
    if (twin) return twin
    const event = {
      press: randomUUID(),
      action: action.kind,
      id: action.id,
      ...(action.label ? { label: action.label } : {}),
      ...(action.inverse ? { inverse: action.inverse } : {}),
      payload,
      person,
      ...(user ? { user } : {}),
      at: new Date(at).toISOString(),
      source: { plugin: 'dsh-card-board', board, card, ...(row === undefined ? {} : { row }) },
    }
    return record(event)
  }

  async function record(event) {
    await append(event)
    recent.push(event)
    notify(event)
    try {
      const result = publisher()?.emit({ channel: `ui.action.${event.action}`, data: event, key: event.press, source: 'dsh-card-board' })
      if (result === undefined) warn(`press ${event.press} logged; no event publisher is running`)
    } catch (error) {
      warn(`press ${event.press} logged but not published: ${error.message}`)
    }
    return event
  }

  async function undo({ press: id, person, user, board, card }) {
    const events = await list()
    const original = events.find(event => event.press === id && event.action !== UNDO_KIND)
    if (original === undefined || original.source.board !== board || original.source.card !== card) return { problem: 'unknown' }
    if (original.person !== person) return { problem: 'forbidden' }
    if (!original.inverse) return { problem: 'no-inverse' }
    const earlier = events.find(event => event.action === UNDO_KIND && event.undoes === id)
    if (earlier) return { event: earlier }
    const { until: _picked, ...own } = original.payload ?? {}
    const event = {
      press: randomUUID(),
      action: UNDO_KIND,
      of: original.action,
      id: original.id,
      undoes: original.press,
      inverse: original.inverse.kind,
      payload: { ...own, ...(original.inverse.payload ?? {}) },
      person,
      ...(user ? { user } : {}),
      at: new Date(now()).toISOString(),
      source: original.source,
    }
    return { event: await record(event) }
  }

  function begin(event) {
    if (running.has(event.press) || acks.has(event.press)) return false
    running.add(event.press)
    return true
  }

  function skip(event) {
    running.delete(event.press)
  }

  async function acknowledge(event, failure) {
    running.delete(event.press)
    if (acks.has(event.press)) return acks.get(event.press)
    const ack = { ack: event.press, state: failure === undefined ? 'done' : 'unhandled', ...(failure === undefined ? {} : { reason: String(failure).slice(0, 500) }), at: new Date(now()).toISOString(), source: event.source }
    acks.set(event.press, ack)
    await append(ack).catch(error => warn(`acknowledgement of press ${event.press} not logged: ${error.message}`))
    return ack
  }

  async function statesFor(board, card, handled = []) {
    const events = (await list()).filter(event => event.source.board === board && event.source.card === card)
    if (events.length === 0) return []
    const taken = new Set(handled)
    const undone = new Set(events.filter(event => event.action === UNDO_KIND).map(event => event.undoes))
    for (const event of events) if (taken.has(event.press) && !acks.has(event.press)) await acknowledge(event)
    const at = now()
    return events.filter(event => event.action !== UNDO_KIND).map(event => {
      const answered = acks.get(event.press)?.state
      const state = undone.has(event.press) ? 'undone'
        : event.action === 'step' ? 'done'
          : answered ?? (at - Date.parse(event.at) > timeoutSeconds * 1000 ? 'unhandled' : 'pending')
      return { press: event.press, id: event.id, ...(event.source.row === undefined ? {} : { row: event.source.row }), at: event.at, state, ...(event.inverse && state !== 'undone' ? { undoable: true } : {}) }
    })
  }

  return { press, undo, statesFor, list, begin, skip, acknowledge }
}
