const PASSWORD_ALPHABET = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const PASSWORD_LENGTH = 12

export function generateRadminPassword(): string {
  const randomValues = crypto.getRandomValues(new Uint32Array(PASSWORD_LENGTH))
  return Array.from(randomValues, (value) => PASSWORD_ALPHABET[value % PASSWORD_ALPHABET.length]).join('')
}
