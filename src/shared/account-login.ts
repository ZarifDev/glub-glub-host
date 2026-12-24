import type { StorageKind } from './contract'

const EMAIL = /^[^\s@]+@[^\s@]+$/
const GITHUB_LOGIN = /^[a-z\d](-?[a-z\d]){0,38}$/i

/** Whether the text could name an account of that kind; only the invitation tells if it exists. */
export const isAccountLogin = (kind: StorageKind, text: string): boolean => (kind === 'google-drive' ? EMAIL : GITHUB_LOGIN).test(text)
