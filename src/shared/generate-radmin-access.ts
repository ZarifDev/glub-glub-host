const PASSWORD_ALPHABET = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const PASSWORD_LENGTH = 12

const NETWORK_SUFFIX_LENGTH = 4
const NETWORK_SUFFIX_ALPHABET = '23456789'

function randomText(alphabet: string, length: number): string {
  const randomValues = crypto.getRandomValues(new Uint32Array(length))
  return Array.from(randomValues, (value) => alphabet[value % alphabet.length]).join('')
}

export const generateRadminPassword = (): string => randomText(PASSWORD_ALPHABET, PASSWORD_LENGTH)

/** Radmin network names are global, so a bare group name is often already taken. */
export const generateNetworkSuffix = (): string => randomText(NETWORK_SUFFIX_ALPHABET, NETWORK_SUFFIX_LENGTH)
