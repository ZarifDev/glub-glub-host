import { net, powerMonitor } from 'electron'

const ONLINE_POLL_INTERVAL_MS = 10_000

/** Calls back when the PC wakes or the network comes back, so pending work does not wait out its backoff. */
export function watchConnectivity(onBack: () => void): void {
  let wasOnline = net.isOnline()
  setInterval(() => {
    const isOnline = net.isOnline()
    if (isOnline && !wasOnline) onBack()
    wasOnline = isOnline
  }, ONLINE_POLL_INTERVAL_MS)
  powerMonitor.on('resume', onBack)
}
