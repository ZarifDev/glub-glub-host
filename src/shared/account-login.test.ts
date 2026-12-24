import { expect, it } from 'vitest'
import { isAccountLogin } from './account-login'

it('takes an e-mail for Google and a user name for GitHub', () => {
  expect(['ana@x.com', 'ana', 'ana @x.com', ''].map((text) => isAccountLogin('google-drive', text))).toEqual([true, false, false, false])
  expect(['Ana-9', 'ana@x.com', '-ana', 'ana--b', ''].map((text) => isAccountLogin('github', text))).toEqual([true, false, false, false, false])
})
