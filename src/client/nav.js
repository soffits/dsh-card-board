const NAMES = ['board', 'card', 'row']

export function readNav(search) {
  const params = new URLSearchParams(search)
  const nav = {}
  for (const name of NAMES) {
    const value = params.get(name)
    if (value) nav[name] = value
  }
  return nav
}

export function writeNav(search, nav) {
  const params = new URLSearchParams(search)
  for (const name of NAMES) params.delete(name)
  for (const name of NAMES) if (nav?.[name]) params.set(name, nav[name])
  const query = params.toString()
  return query ? `?${query}` : ''
}

export const hasNav = search => Boolean(readNav(search).card)
