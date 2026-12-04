import { TAG, viewerOf } from '@soffits/dsh-plugin-sdk/host'
import { mayAct, maySee, maySeeCard, withoutActions } from './access.js'
import { parseArrangement } from './arrange.js'
import { ID_PATTERN, KEY_PATTERN, PRESS_KINDS, findAction } from './schema.js'
import { cardVersions, freshness, parseSeen } from './seen.js'
import { createFolderSource, createSources } from './sources.js'

export const BOARDS_PATH = '/api/card-board/boards'
export const BOARD_PATH = '/api/card-board/board'
export const CARD_PATH = '/api/card-board/card'
export const EVENTS_PATH = '/api/card-board/events'
export const SEEN_PATH = '/api/card-board/seen'
export const ARRANGE_PATH = '/api/card-board/arrange'
export const ACTION_PATH = '/api/card-board/action'
export const LOCALE_PATH = '/api/card-board/locale'
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/

const HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'private, no-cache',
  'x-content-type-options': 'nosniff',
}

function json(status, body, extra = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...HEADERS, ...extra } })
}

const NO_PROVIDER = 'This board needs a sign-in plugin that provides requestIdentity, and none is running.'

export function createRoutes({ dataDir, source, people, identity, pollSeconds, presses, seen, arrange, watches, messages, streams, version = '' }) {
  const sources = createSources({ folder: createFolderSource({ dataDir, watches }), command: source })

  async function access(board) {
    const viewer = await viewerOf(people, identity())
    if (viewer.unavailable) return { refused: json(503, { error: NO_PROVIDER }) }
    const entry = await sources.board(board)
    if (viewer.mode === 'people' && !maySee(viewer, entry?.board)) return { refused: json(403, { error: 'You can’t see this board.' }) }
    if (entry === undefined) return { refused: json(404, { error: 'No such board.' }) }
    return { viewer, entry, person: viewer.mode === 'owner' ? 'owner' : viewer.person, canAct: mayAct(viewer, entry.board) }
  }

  function decorate(card, states, seenBoard, canAct) {
    if (!canAct && card.card !== undefined) card = { ...card, card: withoutActions(card.card) }
    let entry = states[card.id] ? { ...card, presses: states[card.id] } : card
    if (card.card === undefined) return entry
    const versions = cardVersions(card.card)
    entry = { ...entry, ...versions }
    const fresh = freshness(seenBoard, { id: card.id, ...versions })
    return fresh ? { ...entry, fresh } : entry
  }

  async function locale(request) {
    const tag = new URL(request.url).searchParams.get('tag') ?? 'en'
    if (!TAG.test(tag)) return json(400, { error: 'Not a language id.' })
    return json(200, await messages(tag))
  }

  async function boards() {
    const viewer = await viewerOf(people, identity())
    if (viewer.unavailable) return json(503, { error: NO_PROVIDER })
    const visible = (await sources.list()).filter(entry => viewer.mode === 'owner' || maySee(viewer, entry.board))
    const status = await sources.status()
    const commandProblem = status?.error === undefined ? {} : { commandProblem: { command: status.command, ...(viewer.mode === 'owner' ? { error: status.error } : {}) } }
    return json(200, {
      mode: viewer.mode,
      pollSeconds,
      boards: visible.map(entry => ({ id: entry.id, title: entry.board?.title ?? entry.id })),
      ...commandProblem,
    })
  }

  async function board(request) {
    const id = new URL(request.url).searchParams.get('id') ?? ''
    if (!ID_PATTERN.test(id)) return json(400, { error: 'Not a board id.' })
    const found = await access(id)
    if (found.refused) return found.refused
    const { viewer, entry, person, canAct } = found
    const states = canAct ? await pressStates(id) : {}
    const tag = await sources.boardTag(id, `${version}\0${viewer.mode}\0${person ?? ''}\0${canAct}\0${await seen.tag(person)}\0${await arrange.tag(person)}\0${JSON.stringify(states)}`)
    if (request.headers.get('if-none-match') === tag) return new Response(null, { status: 304, headers: { ...HEADERS, etag: tag } })
    const seenBoard = await seen.board(person, id)
    const cards = (await sources.cards(id, entry.board))
      .filter(card => maySeeCard(viewer, entry.board, card.id))
      .map(card => decorate(card, states, seenBoard, canAct))
    const arrangement = await arrange.get(person, id)
    return json(200, { id, title: entry.board?.title ?? id, ...(entry.board?.assistant ? { assistant: entry.board.assistant } : {}), ...(canAct ? {} : { readOnly: true }), ...(arrangement ? { arrangement } : {}), problems: [...entry.problems, ...(await sources.problems(id))], cards }, { etag: tag })
  }

  async function card(request) {
    const params = new URL(request.url).searchParams
    const boardId = params.get('board') ?? ''
    const id = params.get('id') ?? ''
    if (!ID_PATTERN.test(boardId) || !ID_PATTERN.test(id)) return json(400, { error: 'Say which board and card.' })
    const found = await access(boardId)
    if (found.refused) return found.refused
    const { viewer, entry, person, canAct } = found
    if (!maySeeCard(viewer, entry.board, id)) return json(404, { error: 'No such card.' })
    const states = canAct ? await pressStates(boardId) : {}
    const tag = await sources.cardTag(boardId, id, `${version}\0${viewer.mode}\0${person ?? ''}\0${canAct}\0${await seen.tag(person)}\0${JSON.stringify(states[id] ?? null)}`)
    if (request.headers.get('if-none-match') === tag) return new Response(null, { status: 304, headers: { ...HEADERS, etag: tag } })
    const one = (await sources.cards(boardId, entry.board, id))[0]
    if (one === undefined) return json(404, { error: 'No such card.' })
    return json(200, decorate(one, states, await seen.board(person, boardId), canAct), { etag: tag })
  }

  async function events(request) {
    const id = new URL(request.url).searchParams.get('board') ?? ''
    if (!ID_PATTERN.test(id)) return json(400, { error: 'Not a board id.' })
    const found = await access(id)
    if (found.refused) return found.refused
    return streams.respond(request, async ({ send, end }) => {
      const unarrange = arrange.subscribe((who, board) => { if (who === found.person && board === id) send({ type: 'arrange' }) })
      let unwatch
      try {
        unwatch = await sources.watch(id, async change => {
          if (change.type === 'board') {
            const again = await access(id)
            if (again.refused) {
              send({ type: 'gone' })
              end()
              return
            }
          }
          if (change.type === 'card') {
            const now = await sources.board(id)
            if (!maySeeCard(found.viewer, now?.board, change.id)) return
          }
          send(change)
        })
      } catch (error) {
        unarrange()
        throw error
      }
      send({ type: 'hello' })
      return () => {
        unwatch()
        unarrange()
      }
    })
  }

  async function seenRoute(request) {
    let body
    try {
      body = parseSeen(await request.json())
    } catch {
      body = undefined
    }
    if (body === undefined) return json(400, { error: 'The body must be { board, cards: { <id>: { v, rows? } } }.' })
    const found = await access(body.board)
    if (found.refused) return found.refused
    const present = new Set((await sources.cards(body.board, found.entry.board))
      .filter(entry => maySeeCard(found.viewer, found.entry.board, entry.id)).map(entry => entry.id))
    await seen.record(found.person, body.board, body.cards, present)
    return json(200, { ok: true })
  }

  async function pressStates(board) {
    const cards = new Set((await presses.list()).filter(event => event.source.board === board).map(event => event.source.card))
    const states = {}
    for (const card of [...cards].sort()) {
      if (!ID_PATTERN.test(card)) continue
      states[card] = await presses.statesFor(board, card, (await sources.card(board, card))?.handled)
    }
    return states
  }

  async function arrangeRoute(request) {
    let body
    try {
      body = await request.json()
    } catch {
      return json(400, { error: 'The body must be JSON.' })
    }
    const board = body?.board
    const arrangement = body?.reset === true ? null : parseArrangement(body)
    if (typeof board !== 'string' || !ID_PATTERN.test(board) || arrangement === undefined) return json(400, { error: 'The body must be { board, pinned: [card], order: [card] } or { board, reset: true }.' })
    const found = await access(board)
    if (found.refused) return found.refused
    if (arrangement === null) await arrange.reset(found.person, board)
    else await arrange.set(found.person, board, arrangement)
    return json(200, { ok: true })
  }

  async function action(request) {
    let body
    try {
      body = await request.json()
    } catch {
      return json(400, { error: 'The body must be JSON.' })
    }
    const { board, card, row, id, until, undo } = body ?? {}
    if (undo !== undefined) return undoPress({ board, card, undo })
    if (typeof board !== 'string' || !ID_PATTERN.test(board) || typeof card !== 'string' || !ID_PATTERN.test(card) || typeof id !== 'string')
      return json(400, { error: 'Say which board, card and action.' })
    if (row !== undefined && !(Number.isInteger(row) && row >= 0) && !(typeof row === 'string' && KEY_PATTERN.test(row))) return json(400, { error: 'row must be a row key, or the index of a row without one.' })
    if (until !== undefined && (typeof until !== 'string' || !DATE_TIME.test(until) || Number.isNaN(Date.parse(until))))
      return json(400, { error: 'until must be an ISO date-time with a zone.' })
    const viewer = await viewerOf(people, identity())
    if (viewer.unavailable) return json(503, { error: NO_PROVIDER })
    const entry = await sources.board(board)
    if (!mayAct(viewer, entry?.board) || entry === undefined || !maySeeCard(viewer, entry.board, card)) return json(403, { error: 'You can’t act on this board.' })
    const found = findAction(await sources.card(board, card), id, row)
    if (found === undefined || !PRESS_KINDS.includes(found.kind)) return json(409, { error: 'This action isn’t on the card any more.' })
    const payload = { ...(found.payload ?? {}), ...(found.kind === 'snooze' && until !== undefined && found.payload?.until === undefined ? { until } : {}) }
    const event = await presses.press({
      action: found,
      person: viewer.mode === 'owner' ? 'owner' : viewer.person,
      user: identity()?.current?.()?.id,
      board,
      card,
      row,
      payload,
    })
    handOver(event)
    return json(200, { press: event.press, state: 'pending', at: event.at, ...(event.inverse ? { undoable: true } : {}) })
  }

  async function undoPress({ board, card, undo }) {
    if (typeof board !== 'string' || !ID_PATTERN.test(board) || typeof card !== 'string' || !ID_PATTERN.test(card) || typeof undo !== 'string' || undo.length > 100)
      return json(400, { error: 'Say which board, card and press.' })
    const viewer = await viewerOf(people, identity())
    if (viewer.unavailable) return json(503, { error: NO_PROVIDER })
    const entry = await sources.board(board)
    if (!mayAct(viewer, entry?.board) || entry === undefined || !maySeeCard(viewer, entry.board, card)) return json(403, { error: 'You can’t act on this board.' })
    const result = await presses.undo({ press: undo, person: viewer.mode === 'owner' ? 'owner' : viewer.person, user: identity()?.current?.()?.id, board, card })
    if (result.problem === 'forbidden') return json(403, { error: 'You can’t act on this board.' })
    if (result.problem) return json(409, { error: 'This action can’t be undone.' })
    handOver(result.event)
    return json(200, { press: result.event.press, state: 'pending', at: result.event.at, undoes: result.event.undoes })
  }

  function handOver(event) {
    const { board, card } = event.source
    if (!presses.begin(event)) return
    sources.handles(board).then(async handled => {
      if (!handled) return presses.skip(event)
      let failure
      try {
        await sources.press(board, event)
      } catch (error) {
        failure = error.message
      }
      await presses.acknowledge(event, failure)
      sources.touch(board, card)
    }).catch(error => presses.acknowledge(event, error.message))
  }

  const routes = [
    { path: BOARDS_PATH, methods: ['GET'], requestBody: 'buffered', fetch: boards },
    { path: BOARD_PATH, methods: ['GET'], requestBody: 'buffered', fetch: board },
    { path: CARD_PATH, methods: ['GET'], requestBody: 'buffered', fetch: card },
    { path: EVENTS_PATH, methods: ['GET'], requestBody: 'buffered', fetch: events },
    { path: SEEN_PATH, methods: ['POST'], requestBody: 'buffered', fetch: seenRoute },
    { path: ARRANGE_PATH, methods: ['POST'], requestBody: 'buffered', fetch: arrangeRoute },
    { path: LOCALE_PATH, methods: ['GET'], requestBody: 'buffered', fetch: locale },
    { path: ACTION_PATH, methods: ['POST'], requestBody: 'buffered', fetch: action },
  ]
  return routes
}
