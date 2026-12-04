import { useLayoutEffect, useRef } from 'react'

const MS = 240

export function useGlide(gridRef, orderKey) {
  const spots = useRef(new Map())
  const lastKey = useRef(orderKey)
  useLayoutEffect(() => {
    const grid = gridRef.current
    if (!grid) return
    const next = new Map()
    const animate = lastKey.current !== orderKey && typeof matchMedia === 'function' && !matchMedia('(prefers-reduced-motion: reduce)').matches
    for (const el of grid.children) {
      const id = el.dataset?.card
      if (id === undefined) continue
      const spot = { x: el.offsetLeft, y: el.offsetTop }
      const was = spots.current.get(id)
      if (animate && was && typeof el.animate === 'function' && (Math.abs(was.x - spot.x) > 1 || Math.abs(was.y - spot.y) > 1)) {
        el.animate([{ transform: `translate(${was.x - spot.x}px, ${was.y - spot.y}px)` }, { transform: 'none' }], { duration: MS, easing: 'cubic-bezier(.2,.7,.2,1)' })
      }
      next.set(id, spot)
    }
    spots.current = next
    lastKey.current = orderKey
  })
}
