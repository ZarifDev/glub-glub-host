import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, it, vi } from 'vitest'

vi.mock('../../app/glub-glub-host', () => ({ hostApi: {} }))
beforeEach(() => vi.resetModules())

async function render(isDriveOffered: boolean, kind?: 'github' | 'google-drive'): Promise<string> {
  vi.doMock('../../../../shared/google-oauth-app', () => ({ isDriveOffered }))
  const { LoginScreen } = await import('./LoginScreen')
  return renderToStaticMarkup(<LoginScreen kind={kind} onLoggedIn={() => undefined} />)
}

it('shows Google Drive as coming soon, with nothing to click, while the app has no Google client id', async () => {
  expect(await render(false)).toMatch(/<button[^>]*disabled=""[^>]*>(?:(?!<button).)*Google Drive \(em breve\)/)
  expect(await render(false, 'github')).not.toContain('Google')
})

it('lets the person choose, unless the group needs one of them', async () => {
  const choice = await render(true)
  expect(choice).toContain('GitHub')
  expect(choice).toContain('Google Drive')
  expect(await render(true, 'google-drive')).not.toContain('GitHub')
})
