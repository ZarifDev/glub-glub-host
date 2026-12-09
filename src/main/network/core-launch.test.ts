import { describe, expect, it } from 'vitest'
import { buildCoreLaunch, forwardRule } from './core-launch'
import { DEFAULT_PUBLIC_PEERS } from './group-network'

const network = { name: 'glub-rede', secret: 'segredo' }
const options = { network, hostname: 'ana', virtualAddress: '10.126.4.20/16', logDir: 'C:\logs' }

const valuesOf = (args: string[], flag: string): string[] => args.flatMap((arg, index) => (arg === flag ? [args[index + 1]] : []))

describe('buildCoreLaunch', () => {
  it('runs without a TUN device and keeps the secret out of the command line', () => {
    const { args, env } = buildCoreLaunch(options)
    expect(valuesOf(args, '--no-tun')).toEqual(['true'])
    expect(valuesOf(args, '--network-name')).toEqual(['glub-rede'])
    expect(valuesOf(args, '--ipv4')).toEqual(['10.126.4.20/16'])
    expect(valuesOf(args, '--hostname')).toEqual(['ana'])
    expect(args).not.toContain('segredo')
    expect(env).toEqual({ ET_NETWORK_SECRET: 'segredo' })
  })

  it('uses the default public nodes unless the group lists its own', () => {
    expect(valuesOf(buildCoreLaunch(options).args, '--peers')).toEqual(DEFAULT_PUBLIC_PEERS)
    const own = { ...options, network: { ...network, peers: ['tcp://no.do.dono:11010', 'udp://outro:11010'] } }
    expect(valuesOf(buildCoreLaunch(own).args, '--peers')).toEqual(['tcp://no.do.dono:11010', 'udp://outro:11010'])
  })

  it('forwards the local game port to the host only when there is one', () => {
    expect(buildCoreLaunch(options).args).not.toContain('--port-forward')
    expect(valuesOf(buildCoreLaunch({ ...options, forwardTo: '10.126.1.2' }).args, '--port-forward')).toEqual([
      'tcp://127.0.0.1:25570/10.126.1.2:25565'
    ])
  })
})

describe('forwardRule', () => {
  it('binds on loopback only, so nobody else on the LAN reaches the host through this PC', () => {
    expect(forwardRule('10.126.200.3')).toBe('tcp://127.0.0.1:25570/10.126.200.3:25565')
  })
})
