import { Buffer } from 'node:buffer'

const limit = 256 * 1024
type Fields = Record<string, unknown>

export function check(condition: unknown): asserts condition {
  if (!condition) throw new Error('Invalid Monitor message')
}

export function object(value: unknown): value is Fields {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

export function fields(value: unknown, required: string[], optional: string[] = []): asserts value is Fields {
  check(object(value) && required.every(k => Object.hasOwn(value, k)))
  check(Object.keys(value).every(k => required.includes(k) || optional.includes(k)))
}

export function key(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 128 && !/[^a-zA-Z0-9_.:-]/.test(value)
}

// JSON.parse validates the grammar but silently overwrites duplicate keys.
// Inspect the original tokens too, decoding escapes before comparing names.
export function parseObject(body: Buffer): Fields {
  check(body.length > 0 && body.length <= limit)
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(body)
  const value: unknown = JSON.parse(text)
  check(object(value))
  const stack: Set<string>[] = []
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '{' || text[i] === '[') {
      check(stack.length < 32)
      stack.push(new Set())
    } else if (text[i] === '}' || text[i] === ']') {
      stack.pop()
    } else if (text[i] === '"') {
      const start = i
      while (text[++i] !== '"') if (text[i] === '\\') i++
      const end = i + 1
      while (/\s/.test(text[i + 1])) i++
      if (text[i + 1] === ':') {
        const name: string = JSON.parse(text.slice(start, end))
        const keys = stack[stack.length - 1]
        check(!keys.has(name))
        keys.add(name)
      }
    }
  }
  return value
}

export function frame(message: Fields) {
  const body = Buffer.from(JSON.stringify(message))
  check(body.length > 0 && body.length <= limit)
  const header = Buffer.alloc(4)
  header.writeUInt32BE(body.length)
  return Buffer.concat([header, body])
}

// Accumulate at most a header and one bounded body, even on bytewise reads.
export class Frames {
  private header = Buffer.alloc(4)
  private block = this.header
  private offset = 0

  get incomplete() {
    return this.offset !== 0 || this.block !== this.header
  }

  push(bytes: Buffer, receive: (message: Fields) => void) {
    for (let i = 0; i < bytes.length;) {
      const size = bytes.copy(this.block, this.offset, i)
      i += size
      this.offset += size
      if (this.offset !== this.block.length) continue
      this.offset = 0
      if (this.block === this.header) {
        const length = this.header.readUInt32BE()
        check(length > 0 && length <= limit)
        this.block = Buffer.alloc(length)
      } else {
        const body = this.block
        this.block = this.header
        receive(parseObject(body))
      }
    }
  }
}
