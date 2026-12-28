import { gunzipSync } from 'node:zlib'

import { TEST_MEDIA_FACTS, TEST_MEDIA_MIME } from './media/consts.js'
import { MEDIA_SAMPLES } from './media/samples.local.js'
import type { TestMedia, TestMediaFormat, TestMediaKit } from './media/types.js'

/** See {@link TestMediaKit}: the samples ship with the kit — the test tools carry nothing that writes sound or video. */
export const createTestMediaKit = (): TestMediaKit => {
  const samples = new Map<TestMediaFormat, TestMedia>()

  const sample: TestMediaKit['sample'] = format => {
    const held = samples.get(format)
    if (held != null) return held
    const bytes = new Uint8Array(gunzipSync(Buffer.from(MEDIA_SAMPLES[format], 'base64')))
    const [name, mime] = [`sample.${format}`, TEST_MEDIA_MIME[format]]
    const made: TestMedia = {
      format, name, mime, bytes, ...TEST_MEDIA_FACTS[format],
      upload: { path: name, body: bytes, size: bytes.byteLength, type: mime },
      payload: { name, mimeType: mime, buffer: Buffer.from(bytes) },
    }
    samples.set(format, made)

    return made
  }

  return { sample }
}

/** The samples of every kit. */
export const testMediaKit: TestMediaKit = createTestMediaKit()
