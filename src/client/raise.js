import { useEffect, useMemo, useState } from 'react'
import { isRaised, nextRaiseChange } from '../arrange.js'

const MAX_WAIT_MS = 2 ** 31 - 1
const SLACK_MS = 25

export function useRaised(entries) {
  const [now, setNow] = useState(() => Date.now())
  const raises = entries.filter(entry => entry.card?.raise).map(entry => [entry.id, entry.card.raise])
  const key = JSON.stringify(raises)
  useEffect(() => {
    let timer
    const arm = () => {
      clearTimeout(timer)
      const current = Date.now()
      setNow(current)
      const next = nextRaiseChange(raises.map(([, raise]) => raise), current)
      if (next !== undefined) timer = setTimeout(arm, Math.min(next - current + SLACK_MS, MAX_WAIT_MS))
    }
    const wake = () => { if (document.visibilityState === 'visible') arm() }
    arm()
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('focus', wake)
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', wake); window.removeEventListener('focus', wake) }
  }, [key])
  return useMemo(() => new Set(raises.filter(([, raise]) => isRaised(raise, now)).map(([id]) => id)), [key, now])
}
