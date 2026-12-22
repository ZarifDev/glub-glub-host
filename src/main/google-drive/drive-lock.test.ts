/** Friends racing for the same lock, over a Google that answers late, with old data, or not at all. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HostLock } from '../../shared/contract'
import { publishPlayerProfile, readPlayerProfile } from '../group/player-profiles'
import { HostLease, LOCK_STALE_AFTER_MS, readLock, type ClaimResult } from '../session/host-lease'
import { DriveAccess } from './drive-access'
import { resolveDriveGroup } from './drive-groups'
import { DriveStorage } from './drive-storage'
import { FakeGoogle, type GoogleFault } from './fake-google.test-support'

const FRIENDS = ['ana@x.com', 'bia@x.com', 'caio@x.com', 'duda@x.com']
const ROUNDS = 15
const RACE_TIMEOUT_MS = 60_000
const FIELDS = { playerName: 'Jogador', radminIp: '26.0.0.1', hasUnsentWorld: false }
const FAULTS: GoogleFault[] = ['offline', 'lost-answer', 'late-write', 'server-error', 'rate-limit']

// Every wait in the app passes in milliseconds.
vi.mock('node:timers/promises', async (original) => {
  const real = await original<typeof import('node:timers/promises')>()
  return { ...real, setTimeout: (ms: number, value?: unknown, options?: object) => real.setTimeout(Math.min(ms, 5), value, options) }
})

/** Same seed, same evening: a failure can be replayed. */
function seededRandom(seed: number): () => number {
  let state = seed + 1
  return () => {
    state = (state * 48271) % 2147483647
    return state / 2147483647
  }
}

async function openGroup() {
  const google = new FakeGoogle()
  vi.stubGlobal('fetch', google.fetch)
  const owner = google.credentialsOf(FRIENDS[0])
  const repo = await resolveDriveGroup({ mode: 'new', name: 'mundo' }, owner)
  for (const friend of FRIENDS.slice(1)) await new DriveAccess(repo, repo.driveFolderId!, owner).addMember(friend)
  const storageOf = (login: string) => new DriveStorage(repo.driveFolderId!, google.credentialsOf(login))
  const leaseOf = (login: string) => new HostLease({ storage: storageOf(login), login, isServing: async () => false })
  return { google, storageOf, leaseOf }
}

const claimedBy = (results: PromiseSettledResult<ClaimResult>[]): number[] =>
  results.flatMap((result, index) => (result.status === 'fulfilled' && result.value.kind === 'claimed' ? [index] : []))

const lockOf = (google: FakeGoogle): HostLock | undefined => {
  const text = google.textOf('lock')
  return text ? JSON.parse(Buffer.from(JSON.parse(text).content, 'base64').toString()) : undefined
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the lock of a group in Google Drive', () => {
  it('goes to exactly one of the friends who open at the same moment', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const random = seededRandom(round)
      const { google, leaseOf } = await openGroup()
      google.latencyMs = () => Math.floor(random() * 4)
      const winners = claimedBy(await Promise.allSettled(FRIENDS.map((login) => leaseOf(login).claim(FIELDS))))
      expect(winners, `rodada ${round}`).toHaveLength(1)
      expect(lockOf(google)?.login).toBe(FRIENDS[winners[0]])
    }
  }, RACE_TIMEOUT_MS)

  it('never goes to two, with old reads, lost answers and writes that land late', async () => {
    let claims = 0
    for (let round = 0; round < ROUNDS; round++) {
      const random = seededRandom(round)
      const { google, leaseOf } = await openGroup()
      google.latencyMs = () => Math.floor(random() * 4)
      google.staleReads = () => Math.floor(random() * 3)
      google.nextFault = () => (random() < 0.25 ? FAULTS[Math.floor(random() * FAULTS.length)] : undefined)
      const winners = claimedBy(await Promise.allSettled(FRIENDS.map((login) => leaseOf(login).claim(FIELDS))))
      expect(winners.length, `rodada ${round}`).toBeLessThanOrEqual(1)
      claims += winners.length
    }
    // The faults must not simply stop everyone.
    expect(claims).toBeGreaterThan(ROUNDS / 4)
  }, RACE_TIMEOUT_MS)

  it('left by a PC that vanished is taken over by one friend only, and the old host finds out', async () => {
    const { google, leaseOf } = await openGroup()
    const [vanished, ...others] = FRIENDS.map(leaseOf)
    await vanished.claim(FIELDS)
    vi.setSystemTime(Date.now() + LOCK_STALE_AFTER_MS + 60_000)
    google.latencyMs = () => 1
    const results = await Promise.allSettled([vanished.renew(), ...others.map((lease) => lease.claim(FIELDS))])
    const winners = claimedBy(results.slice(1) as PromiseSettledResult<ClaimResult>[])
    const isKept = results[0].status === 'fulfilled' && results[0].value === true
    expect(winners.length + Number(isKept)).toBe(1)
    expect(await vanished.renew()).toBe(isKept)
    expect(lockOf(google)?.login).toBe(isKept ? FRIENDS[0] : FRIENDS[winners[0] + 1])
  })

  it('is not undone by a heartbeat sent before the takeover that lands after it', async () => {
    const { google, leaseOf } = await openGroup()
    const [vanished, taker] = FRIENDS.map(leaseOf)
    await vanished.claim(FIELDS)
    const isHeartbeat = (user: string, url: URL) => user === FRIENDS[0] && url.pathname.endsWith(':batchUpdate')
    google.nextFault = ({ user, url }) => (isHeartbeat(user, url) ? 'late-write' : undefined)
    vi.setSystemTime(Date.now() + LOCK_STALE_AFTER_MS + 60_000)
    const renewal = vanished.renew().catch(() => undefined)
    const claim = await taker.claim(FIELDS)
    await renewal
    await new Promise((resolve) => setTimeout(resolve, 30))
    google.nextFault = () => undefined
    const holder = lockOf(google)?.login
    expect(claim.kind === 'claimed' ? FRIENDS[1] : FRIENDS[0]).toBe(holder)
    expect(await vanished.renew()).toBe(holder === FRIENDS[0])
  })

  it('is free again after a release and reaches the next friend, close requests included', async () => {
    const { google, leaseOf, storageOf } = await openGroup()
    const [ana, bia] = FRIENDS.map(leaseOf)
    await ana.claim({ ...FIELDS, acceptsClose: true })
    const held = (await readLock(storageOf(FRIENDS[1])))!.lock!
    expect(await bia.claim(FIELDS)).toMatchObject({ kind: 'taken', lock: { login: FRIENDS[0] } })
    await bia.requestClose(held)
    expect(lockOf(google)?.closeRequestedBy).toBe(FRIENDS[1])
    await ana.release()
    expect(google.textOf('lock')).toBe('')
    expect(await bia.claim(FIELDS)).toEqual({ kind: 'claimed' })
  })

  it('does not get in the way of a friend whose profile is the first of the group', async () => {
    const { leaseOf, storageOf } = await openGroup()
    await leaseOf(FRIENDS[0]).claim(FIELDS)
    await publishPlayerProfile(storageOf(FRIENDS[1]), FRIENDS[1], { nick: 'Bia' })
    expect(await readPlayerProfile(storageOf(FRIENDS[0]), FRIENDS[1])).toMatchObject({ nick: 'Bia' })
  })

  it('damaged by hand can still be taken', async () => {
    const { google, leaseOf } = await openGroup()
    google.setText('lock', 'alguém digitou aqui')
    expect(await leaseOf(FRIENDS[1]).claim(FIELDS)).toEqual({ kind: 'claimed' })
    expect(lockOf(google)?.login).toBe(FRIENDS[1])
  })
})
