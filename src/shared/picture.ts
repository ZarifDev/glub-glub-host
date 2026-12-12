import type { LocalProfile, PhotoSource, Picture } from './contract'

/** A picture chosen before there was a choice of source still counts. */
export const photoSourceOf = ({ photoSource, photo }: LocalProfile): PhotoSource => photoSource ?? (photo ? 'custom' : 'skin')

/** What the screens and the other members need to draw this player. */
export function pictureOf(profile: LocalProfile): Picture {
  const source = photoSourceOf(profile)
  return {
    photo: source === 'custom' ? profile.photo : undefined,
    isGitHubPhoto: source === 'github' || undefined
  }
}
