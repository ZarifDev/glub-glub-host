import { connect } from 'node:net'

const PING_TIMEOUT_MS = 5_000
const HANDSHAKE_PACKET_ID = 0x00
const STATUS_REQUEST_PACKET_ID = 0x00
const STATUS_NEXT_STATE = 1
// -1 asks the server to answer with its own version instead of rejecting ours.
const ANY_PROTOCOL_VERSION = -1
const VARINT_DATA_BITS = 0x7f
const VARINT_CONTINUE_BIT = 0x80
const VARINT_BITS_PER_BYTE = 7
const VARINT_MAX_BYTES = 5

interface DecodedVarInt {
  value: number
  nextOffset: number
}

interface StatusResponse {
  players?: { sample?: { name: string }[] }
}

export function encodeVarInt(value: number): Buffer {
  const bytes: number[] = []
  let remaining = value >>> 0
  do {
    const lowBits = remaining & VARINT_DATA_BITS
    remaining >>>= VARINT_BITS_PER_BYTE
    bytes.push(remaining === 0 ? lowBits : lowBits | VARINT_CONTINUE_BIT)
  } while (remaining !== 0)
  return Buffer.from(bytes)
}

function decodeVarInt(buffer: Buffer, offset: number): DecodedVarInt | undefined {
  let value = 0
  for (let index = 0; index < VARINT_MAX_BYTES; index++) {
    if (offset + index >= buffer.length) return undefined
    const byte = buffer[offset + index]
    value |= (byte & VARINT_DATA_BITS) << (VARINT_BITS_PER_BYTE * index)
    if ((byte & VARINT_CONTINUE_BIT) === 0) return { value, nextOffset: offset + index + 1 }
  }
  throw new Error('Resposta inválida do servidor')
}

function framePacket(packetId: number, ...fields: Buffer[]): Buffer {
  const body = Buffer.concat([encodeVarInt(packetId), ...fields])
  return Buffer.concat([encodeVarInt(body.length), body])
}

function encodeString(text: string): Buffer {
  const bytes = Buffer.from(text, 'utf8')
  return Buffer.concat([encodeVarInt(bytes.length), bytes])
}

function encodePort(port: number): Buffer {
  const bytes = Buffer.alloc(2)
  bytes.writeUInt16BE(port)
  return bytes
}

function readStatusJson(buffer: Buffer): string | undefined {
  const packetLength = decodeVarInt(buffer, 0)
  if (!packetLength || buffer.length < packetLength.nextOffset + packetLength.value) return undefined
  const packetId = decodeVarInt(buffer, packetLength.nextOffset)!
  const jsonLength = decodeVarInt(buffer, packetId.nextOffset)!
  return buffer.toString('utf8', jsonLength.nextOffset, jsonLength.nextOffset + jsonLength.value)
}

export function fetchOnlinePlayers(host: string, port: number): Promise<string[]> {
  return new Promise((resolve, reject) => {
    let received = Buffer.alloc(0)
    const socket = connect({ host, port })
    socket.setTimeout(PING_TIMEOUT_MS, () => socket.destroy(new Error('Servidor sem resposta')))
    socket.on('error', reject)
    socket.on('connect', () => {
      socket.write(
        framePacket(
          HANDSHAKE_PACKET_ID,
          encodeVarInt(ANY_PROTOCOL_VERSION),
          encodeString(host),
          encodePort(port),
          encodeVarInt(STATUS_NEXT_STATE)
        )
      )
      socket.write(framePacket(STATUS_REQUEST_PACKET_ID))
    })
    socket.on('data', (chunk: Buffer) => {
      received = Buffer.concat([received, chunk])
      try {
        const json = readStatusJson(received)
        if (json === undefined) return
        socket.end()
        const status = JSON.parse(json) as StatusResponse
        resolve(status.players?.sample?.map((player) => player.name) ?? [])
      } catch (error) {
        socket.destroy()
        reject(error)
      }
    })
    socket.on('end', () => reject(new Error('Servidor fechou a conexão')))
  })
}
