import type { TestDocumentPayload } from '../documents/types.js'
import type { UploadInput } from '../upload/types.js'

// Kept as a type: a closed string union, the values a test passes.
/** A format the kit has a sample of: sound, video, pictures. */
export type TestMediaFormat = 'mp3' | 'wav' | 'mp4' | 'webm' | 'png' | 'jpg'

/** What a sample holds — what a test compares the application's answer with. */
export interface TestMediaFacts {
  /** Its length, seconds; absent for a picture. */
  seconds?: number
  /** The picture's size, pixels; absent for a sound file. */
  width?: number
  height?: number
  /** Whether it has sound. */
  sound: boolean
  /** The title a sound file names. */
  title?: string
}

/** One media file. */
export interface TestMedia extends TestMediaFacts {
  format: TestMediaFormat
  name: string
  mime: string
  bytes: Uint8Array
  /** The file for `kit.upload.through(...).send([...])`. */
  upload: UploadInput
  /** The file for `page.locator('input[type="file"]').setInputFiles(...)`. */
  payload: TestDocumentPayload
}

/** Sound, video and picture files under test: real ones, a few kilobytes each — a test needs no fixture on disk. */
export interface TestMediaKit {
  /** A ready file of the format; the same bytes on every call. */
  sample: (format: TestMediaFormat) => TestMedia
}
