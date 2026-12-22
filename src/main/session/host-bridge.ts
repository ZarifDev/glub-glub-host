import { openHostBridge, type Bridge } from '../bridge/bridge'
import { openPublicTunnel } from '../bridge/public-tunnel'
import type { HostLease } from './host-lease'
import { MINECRAFT_PORT } from './minecraft/server-files'

const TUNNEL_FAREWELL_MS = 2_000

/** Friends reach it straight over Radmin and through the public tunnel; without either they still join directly. */
export async function openSessionBridge(lease: HostLease): Promise<Bridge | undefined> {
  try {
    const bridge = await openHostBridge({ host: '127.0.0.1', port: MINECRAFT_PORT })
    lease.announce({ hasBridge: true }).catch((error: unknown) => console.warn('Ponte não publicada', error))
    const tunnel = openPublicTunnel({
      localPort: bridge.sealedPort,
      onAddress: (address) => {
        lease.announce({ tunnel: { ...address, key: bridge.key } }).catch((error: unknown) => console.warn('Túnel não publicado', error))
      }
    })
    return {
      port: bridge.port,
      samplePressure: bridge.samplePressure,
      close: () => {
        bridge.close()
        // The goodbye still has to cross the tunnel, or a friend on it alone is left waiting.
        setTimeout(tunnel.close, TUNNEL_FAREWELL_MS).unref()
      }
    }
  } catch (error) {
    console.warn('Ponte não aberta', error)
    return undefined
  }
}
