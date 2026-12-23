/** Made by the owner in Google Cloud, type "Desktop app", and public. */
export const GOOGLE_OAUTH_CLIENT_ID = '276592125859-kpc717t2qqpt0mtg4gjgd115t1chdecp.apps.googleusercontent.com'

/** Where `google-login-relay` was published; it holds the secret. While empty, Google Drive is shown as coming soon. */
export const GOOGLE_LOGIN_RELAY_URL: string = 'https://glub-glub-login.glubglubhost.workers.dev'

export const isDriveOffered = GOOGLE_LOGIN_RELAY_URL !== ''
