const TOKEN_URL = 'https://oauth2.googleapis.com/token'
// Only a PC waiting for its own sign-in answers here, so a code taken from a website is of no use.
const LOOPBACK_REDIRECT = /^http:\/\/127\.0\.0\.1:\d+$/
const MAX_BODY_LENGTH = 8_192
const FIELDS_BY_GRANT = {
  authorization_code: ['code', 'code_verifier', 'redirect_uri'],
  refresh_token: ['refresh_token']
}

const refuse = (error, status) => Response.json({ error }, { status })

/** Only what the app sends, or undefined. */
function readGrant(body) {
  const sent = new URLSearchParams(body)
  const grantType = sent.get('grant_type')
  if (!Object.hasOwn(FIELDS_BY_GRANT, grantType)) return undefined
  const names = FIELDS_BY_GRANT[grantType]
  if (names.some((name) => !sent.get(name))) return undefined
  if (names.includes('redirect_uri') && !LOOPBACK_REDIRECT.test(sent.get('redirect_uri'))) return undefined
  return { grant_type: grantType, ...Object.fromEntries(names.map((name) => [name, sent.get(name)])) }
}

/** Adds the secret Google asks for to the app's sign-in. Nothing that passes here is kept or logged. */
export default {
  async fetch(request, { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, LOGIN_LIMIT }) {
    if (request.method !== 'POST') return refuse('method_not_allowed', 405)
    if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) return refuse('relay_not_configured', 500)
    const { success } = await LOGIN_LIMIT.limit({ key: request.headers.get('cf-connecting-ip') ?? '' })
    if (!success) return refuse('too_many_requests', 429)
    if (!(Number(request.headers.get('content-length')) <= MAX_BODY_LENGTH)) return refuse('invalid_request', 413)
    const grant = readGrant(await request.text())
    if (!grant) return refuse('invalid_request', 400)
    const answer = await fetch(TOKEN_URL, {
      method: 'POST',
      body: new URLSearchParams({ ...grant, client_id: GOOGLE_CLIENT_ID, client_secret: GOOGLE_CLIENT_SECRET })
    })
    return new Response(answer.body, { status: answer.status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
  }
}
