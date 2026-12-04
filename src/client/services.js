import { useSyncExternalStore } from 'react'

export const OWNER = '@soffits/dsh-card-board'

export const api = path => new URL(`api/card-board/${path}`, document.baseURI).href

function createStore() {
  let value = null
  const listeners = new Set()
  return {
    get: () => value,
    set: next => { value = next; for (const listener of listeners) listener() },
    subscribe: listener => { listeners.add(listener); return () => { listeners.delete(listener) } },
  }
}

export const kitStore = createStore()
export const buttonsStore = createStore()

export const useKit = () => useSyncExternalStore(kitStore.subscribe, kitStore.get)
export const useButtons = () => useSyncExternalStore(buttonsStore.subscribe, buttonsStore.get)
