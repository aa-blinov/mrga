import { useEffect, useState } from 'react'

export type PresenceState = 'open' | 'closing' | 'closed'

export interface AnimatedPresenceResult {
  mounted: boolean
  state: PresenceState
}

export function useAnimatedPresence(open: boolean, durationMs = 160): AnimatedPresenceResult {
  const [mounted, setMounted] = useState(open)
  const [state, setState] = useState<PresenceState>(open ? 'open' : 'closed')

  useEffect(() => {
    if (open) {
      setMounted(true)
      setState('open')
      return
    }

    if (!mounted) {
      setState('closed')
      return
    }

    setState('closing')
    const timer = window.setTimeout(() => {
      setMounted(false)
      setState('closed')
    }, durationMs)

    return () => window.clearTimeout(timer)
  }, [open, mounted, durationMs])

  return { mounted, state }
}
