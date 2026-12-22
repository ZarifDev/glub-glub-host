/** Made by the owner in Google Cloud, type "Desktop app", and public. While empty, released builds do not offer Google Drive. */
export const GOOGLE_OAUTH_CLIENT_ID: string = ''

// `npm run dev` shows the screens before the client exists; signing in still needs it.
export const isDriveOffered = GOOGLE_OAUTH_CLIENT_ID !== '' || import.meta.env.MODE === 'development'
