import { describe, expect, test } from 'bun:test'
import { TEST_MEDIA_FACTS, TEST_MEDIA_MIME } from '../src/media/consts.js'
import type { TestMediaFormat } from '../src/media/types.js'
import { testMediaKit } from '../src/media.js'
import { makeTestKit } from '../src/index.js'

/** `kit.media` — each sample is a file of the kind it names, told by its own first bytes, and holds what its facts say. Offline. */

const latin = (bytes: Uint8Array, from: number, to: number): string => Buffer.from(bytes.subarray(from, to)).toString('latin1')
const SIGNATURE: Record<TestMediaFormat, (bytes: Uint8Array) => boolean> = {
  mp3: bytes => latin(bytes, 0, 3) === 'ID3',
  wav: bytes => latin(bytes, 0, 4) === 'RIFF' && latin(bytes, 8, 12) === 'WAVE',
  mp4: bytes => latin(bytes, 4, 8) === 'ftyp',
  webm: bytes => Buffer.from(bytes.subarray(0, 4)).toString('hex') === '1a45dfa3' && latin(bytes, 0, 64).includes('webm'),
  png: bytes => latin(bytes, 1, 4) === 'PNG',
  jpg: bytes => Buffer.from(bytes.subarray(0, 3)).toString('hex') === 'ffd8ff',
}

describe('viable-test-kit — media', () => {
  test.each(Object.keys(SIGNATURE) as TestMediaFormat[])('the %s sample is a real file of its kind, small, the same on every call', format => {
    const sample = testMediaKit.sample(format)

    expect(SIGNATURE[format](sample.bytes)).toBe(true)
    expect(sample.bytes.byteLength).toBeLessThan(40_000)
    expect(sample).toMatchObject({ format, name: `sample.${format}`, mime: TEST_MEDIA_MIME[format], ...TEST_MEDIA_FACTS[format] })
    expect(sample.upload).toEqual({ path: sample.name, body: sample.bytes as Uint8Array<ArrayBuffer>, size: sample.bytes.byteLength, type: sample.mime })
    expect(sample.payload).toEqual({ name: sample.name, mimeType: sample.mime, buffer: Buffer.from(sample.bytes) })
    expect(testMediaKit.sample(format)).toBe(sample)
  })

  test('the facts are the files\' own', () => {
    const wav = Buffer.from(testMediaKit.sample('wav').bytes)
    // Sixteen-bit mono samples after a 44-byte header, at the rate the header names.
    expect((wav.byteLength - 44) / 2 / wav.readUInt32LE(24)).toBeCloseTo(testMediaKit.sample('wav').seconds!, 1)
    const png = Buffer.from(testMediaKit.sample('png').bytes)
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([testMediaKit.sample('png').width!, testMediaKit.sample('png').height!])
    expect(latin(testMediaKit.sample('mp3').bytes, 0, 200)).toContain(testMediaKit.sample('mp3').title!)
  })

  test('is a member of the kit', () => {
    expect(makeTestKit().media.sample('png').format).toBe('png')
  })
})
