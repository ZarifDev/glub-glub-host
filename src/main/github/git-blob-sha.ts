import { hashObject } from '../git-pack/git-objects'

export const gitBlobSha = (content: Buffer): string => hashObject('blob', content)
