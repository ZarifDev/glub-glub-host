/** One signed-in Google account; the tokens themselves stay inside whoever built it. */
export interface DriveCredentials {
  kind: 'google-drive'
  /** The account's e-mail, which is how Drive names whoever a folder is shared with. */
  login: string
  /** Changes with the sign-in, never with the hourly access token. */
  sessionId: string
  readAccessToken(options?: { isRefreshForced?: boolean }): Promise<string>
  onUnauthorized(): void
}
