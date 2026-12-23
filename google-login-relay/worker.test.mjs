import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import relay from './worker.mjs'

const ENV = { GOOGLE_CLIENT_ID: 'app', GOOGLE_CLIENT_SECRET: 'chave', LOGIN_LIMIT: { limit: async () => ({ success: true }) } }
const LOGIN = { grant_type: 'authorization_code', code: 'codigo', code_verifier: 'prova', redirect_uri: 'http://127.0.0.1:5000' }

const ask = (fields, env = ENV) => {
  const body = new URLSearchParams(fields).toString()
  return relay.fetch(new Request('https://relay.test', { method: 'POST', body, headers: { 'content-length': String(body.length) } }), env)
}

let atGoogle

beforeEach(() => {
  atGoogle = vi.fn(async () => Response.json({ access_token: 'acesso' }))
  vi.stubGlobal('fetch', atGoogle)
})
afterEach(() => vi.unstubAllGlobals())

it('adds the secret to the sign-in and to the renewal, always for its own app', async () => {
  const answer = await ask({ ...LOGIN, client_id: 'outro', client_secret: 'outra', extra: 'x' })
  expect(await answer.json()).toEqual({ access_token: 'acesso' })
  const [url, { body }] = atGoogle.mock.calls[0]
  expect(url).toBe('https://oauth2.googleapis.com/token')
  expect(Object.fromEntries(body)).toEqual({ ...LOGIN, client_id: 'app', client_secret: 'chave' })
  await ask({ grant_type: 'refresh_token', refresh_token: 'renovacao' })
  expect(atGoogle.mock.calls[1][1].body.get('refresh_token')).toBe('renovacao')
})

it("hands back Google's refusal as it came, without the secret", async () => {
  atGoogle.mockResolvedValue(Response.json({ error: 'invalid_grant' }, { status: 400 }))
  const answer = await ask(LOGIN)
  expect(answer.status).toBe(400)
  expect(await answer.text()).toBe('{"error":"invalid_grant"}')
})

it('sends nothing to Google for anything else', async () => {
  const refused = await Promise.all([
    ask({ ...LOGIN, redirect_uri: 'https://site.com' }),
    ask({ ...LOGIN, redirect_uri: 'http://127.0.0.1:5000.site.com' }),
    ask({ ...LOGIN, code_verifier: '' }),
    ask({ grant_type: 'client_credentials' }),
    ask({ grant_type: 'toString' }),
    ask({}),
    ask({ ...LOGIN, code: 'x'.repeat(10_000) }),
    ask(LOGIN, { GOOGLE_CLIENT_ID: 'app' }),
    ask(LOGIN, { ...ENV, LOGIN_LIMIT: { limit: async () => ({ success: false }) } }),
    relay.fetch(new Request('https://relay.test'), ENV)
  ])
  expect(refused.map(({ status }) => status)).toEqual([400, 400, 400, 400, 400, 400, 413, 500, 429, 405])
  expect(atGoogle).not.toHaveBeenCalled()
})
