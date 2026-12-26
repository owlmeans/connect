import type { TestMediaFacts, TestMediaFormat } from './types.js'

/** Each format's media type, as a browser and an upload name it. */
export const TEST_MEDIA_MIME: Readonly<Record<TestMediaFormat, string>> = Object.freeze({
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  mp4: 'video/mp4',
  webm: 'video/webm',
  png: 'image/png',
  jpg: 'image/jpeg',
})

/** The title the `mp3` sample names. */
export const TEST_MEDIA_TITLE = 'Test sound'

const PICTURE = { width: 96, height: 72 }

/** What each sample holds. */
export const TEST_MEDIA_FACTS: Readonly<Record<TestMediaFormat, TestMediaFacts>> = Object.freeze({
  mp3: { seconds: 2, sound: true, title: TEST_MEDIA_TITLE },
  wav: { seconds: 2, sound: true },
  mp4: { seconds: 2, ...PICTURE, sound: true },
  webm: { seconds: 2, ...PICTURE, sound: true },
  png: { ...PICTURE, sound: false },
  jpg: { ...PICTURE, sound: false },
})
