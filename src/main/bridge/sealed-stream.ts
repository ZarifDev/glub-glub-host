/**
 * Encrypts a path that crosses a stranger's server. Whoever does not hold the key can neither read it nor
 * send anything the other side accepts, and a recording played again fails on the fresh random salts.
 */
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto'
import { Duplex } from 'node:stream'

const CIPHER = 'aes-256-gcm'
const SALT_BYTES = 16
const TAG_BYTES = 16
const IV_BYTES = 12
const LENGTH_BYTES = 4
// Larger than any write of the bridge; a longer one is not from it.
const MAX_RECORD_BYTES = 1024 * 1024

export const createBridgeKey = (): string => randomBytes(32).toString('hex')

export function seal(raw: Duplex, key: string, side: 'host' | 'guest'): Duplex {
  const ownSalt = randomBytes(SALT_BYTES)
  const peerSide = side === 'host' ? 'guest' : 'host'
  let sendKey: Buffer | undefined
  let receiveKey: Buffer
  let sentCount = 0
  let receivedCount = 0
  let pending: Buffer = Buffer.alloc(0)
  let held: (() => void) | undefined

  const ivOf = (count: number): Buffer => {
    const iv = Buffer.alloc(IV_BYTES)
    iv.writeUIntBE(count, IV_BYTES - 6, 6)
    return iv
  }
  const encrypt = (bytes: Buffer, done: (error?: Error | null) => void): void => {
    const cipher = createCipheriv(CIPHER, sendKey!, ivOf(sentCount++))
    const body = cipher.update(bytes)
    const tail = cipher.final()
    const tag = cipher.getAuthTag()
    const length = Buffer.alloc(LENGTH_BYTES)
    length.writeUInt32BE(body.length + tail.length + tag.length)
    raw.write(Buffer.concat([length, body, tail, tag]), done)
  }
  const sealed = new Duplex({
    read: () => void raw.resume(),
    write(bytes: Buffer, _encoding, done) {
      if (sendKey) encrypt(bytes, done)
      else held = () => encrypt(bytes, done)
    },
    final: (done) => void raw.end(done),
    destroy(error, done) {
      raw.destroy()
      done(error)
    }
  })

  const open = (record: Buffer): boolean => {
    const decipher = createDecipheriv(CIPHER, receiveKey, ivOf(receivedCount++))
    decipher.setAuthTag(record.subarray(record.length - TAG_BYTES))
    try {
      const body = decipher.update(record.subarray(0, record.length - TAG_BYTES))
      const tail = decipher.final()
      const bytes = tail.length ? Buffer.concat([body, tail]) : body
      if (!sealed.push(bytes)) raw.pause()
      return true
    } catch {
      return false
    }
  }

  raw.on('data', (bytes: Buffer) => {
    pending = pending.length ? Buffer.concat([pending, bytes]) : bytes
    if (!sendKey) {
      if (pending.length < SALT_BYTES) return
      const peerSalt = pending.subarray(0, SALT_BYTES)
      const salts = side === 'host' ? [ownSalt, peerSalt] : [peerSalt, ownSalt]
      const derive = (from: string) => createHmac('sha256', Buffer.from(key, 'hex')).update(from).update(salts[0]).update(salts[1]).digest()
      sendKey = derive(side)
      receiveKey = derive(peerSide)
      pending = pending.subarray(SALT_BYTES)
      held?.()
      held = undefined
    }
    while (pending.length >= LENGTH_BYTES) {
      const length = pending.readUInt32BE()
      if (length < TAG_BYTES || length > MAX_RECORD_BYTES) return void sealed.destroy()
      if (pending.length < LENGTH_BYTES + length) return
      if (!open(pending.subarray(LENGTH_BYTES, LENGTH_BYTES + length))) return void sealed.destroy()
      pending = pending.subarray(LENGTH_BYTES + length)
    }
  })
  raw.on('end', () => sealed.push(null))
  raw.on('error', (error) => sealed.destroy(error))
  raw.on('close', () => sealed.destroy())
  raw.write(ownSalt)
  return sealed
}
