import { createHash } from 'node:crypto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { LocalProfile } from '../../shared/contract'
import { EMPTY_PROFILE } from '../../shared/initial-states'
import { DRIVE_SCOPE } from '../google-drive/google-authorization'
import { GoogleLogin } from './google-login'
import type { ProfileStore } from './profile-store'

const visit = globalThis.fetch
const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status })

let profile: LocalProfile
let savedToken: string | undefined
let requests: { url: string; fields: URLSearchParams }[]
let answerToken: (fields: URLSearchParams) => Response

/** Google's page, as seen from the address the app opens. */
let atGoogle: (page: URL, goBack: (params: Record<string, string>) => Promise<Response>) => Promise<unknown>

beforeEach(() => {
  profile = EMPTY_PROFILE
  savedToken = undefined
  requests = []
  answerToken = () => json({ access_token: 'acesso', refresh_token: 'renovacao', expires_in: 3600, scope: DRIVE_SCOPE })
  atGoogle = (page, goBack) => goBack({ state: page.searchParams.get('state')!, code: 'codigo' })
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.includes('/about')) return json({ user: { emailAddress: 'ana@x.com', photoLink: 'foto' } })
    const fields = init.body as URLSearchParams
    requests.push({ url, fields })
    return answerToken(fields)
  })
})
afterEach(() => vi.unstubAllGlobals())

function openLogin() {
  const pages: URL[] = []
  const login = new GoogleLogin({
    profiles: { load: async () => profile, update: async (change: (current: LocalProfile) => LocalProfile) => (profile = change(profile)) } as unknown as ProfileStore,
    tokens: { load: async () => savedToken, save: async (token) => void (savedToken = token), clear: async () => void (savedToken = undefined) },
    openBrowser: async (url) => {
      const page = new URL(url)
      pages.push(page)
      void atGoogle(page, (params) => visit(`${page.searchParams.get('redirect_uri')}/?${new URLSearchParams(params)}`))
    },
    app: { clientId: 'app', relayUrl: 'https://relay.test' }
  })
  return { login, pages }
}

it('signs in on the browser and proves to Google that it asked', async () => {
  const { login, pages } = openLogin()
  await login.signIn()
  const [{ url, fields }] = requests
  expect(new URL(pages[0].searchParams.get('redirect_uri')!).hostname).toBe('127.0.0.1')
  expect(createHash('sha256').update(fields.get('code_verifier')!).digest('base64url')).toBe(pages[0].searchParams.get('code_challenge'))
  expect(pages[0].href).not.toContain(fields.get('code_verifier'))
  expect(url).toBe('https://relay.test')
  expect(profile.driveAccount).toEqual({ login: 'ana@x.com', avatarUrl: 'foto' })
  expect(savedToken).toBe('renovacao')
  expect(await (await login.loadCredentials())!.readAccessToken()).toBeTruthy()
})

it('ignores a visit that is not the answer it waits for', async () => {
  const { login } = openLogin()
  atGoogle = async (page, goBack) => {
    expect((await goBack({ state: 'outro', code: 'de-outro' })).status).toBe(404)
    await goBack({ state: page.searchParams.get('state')!, code: 'codigo' })
  }
  await login.signIn()
  expect(requests[0].fields.get('code')).toBe('codigo')
})

it('leaves nothing behind when refused, cancelled or without the access to Drive', async () => {
  const { login } = openLogin()
  atGoogle = (page, goBack) => goBack({ state: page.searchParams.get('state')!, error: 'access_denied' })
  await expect(login.signIn()).rejects.toThrow('cancelado')
  atGoogle = async () => login.cancel()
  await expect(login.signIn()).rejects.toThrow('cancelado')
  atGoogle = (page, goBack) => goBack({ state: page.searchParams.get('state')!, code: 'codigo' })
  answerToken = () => json({ access_token: 'acesso', refresh_token: 'renovacao', expires_in: 3600, scope: 'openid' })
  await expect(login.signIn()).rejects.toThrow('Marque o acesso')
  expect(profile.driveAccount).toBeUndefined()
  expect(savedToken).toBeUndefined()
})

it('renews the access once for everyone waiting, and leaves the account when Google takes it back', async () => {
  profile = { ...EMPTY_PROFILE, driveAccount: { login: 'ana@x.com', avatarUrl: '' } }
  savedToken = 'renovacao'
  const { login } = openLogin()
  const credentials = (await login.loadCredentials())!
  expect(await login.loadCredentials()).toBe(credentials)
  await Promise.all([credentials.readAccessToken(), credentials.readAccessToken()])
  await credentials.readAccessToken()
  expect(requests).toHaveLength(1)
  // Without internet the account stays.
  answerToken = () => { throw new TypeError('fetch failed') }
  await expect(credentials.readAccessToken({ isRefreshForced: true })).rejects.toThrow('Sem conexão')
  expect(profile.driveAccount).toBeDefined()
  answerToken = () => json({ error: 'invalid_grant' }, 400)
  await expect(credentials.readAccessToken({ isRefreshForced: true })).rejects.toThrow('Faça login')
  await vi.waitFor(() => expect(profile.driveAccount).toBeUndefined())
  expect(savedToken).toBeUndefined()
})
