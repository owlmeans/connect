import type { TestDocumentFormat } from './types.js'

/** Each format's media type, as a browser and an upload name it. */
export const TEST_DOCUMENT_MIME: Readonly<Record<TestDocumentFormat, string>> = Object.freeze({
  md: 'text/markdown',
  txt: 'text/plain',
  html: 'text/html',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  doc: 'application/msword',
  pdf: 'application/pdf',
})

/** The title of every made sample. */
export const TEST_DOCUMENT_TITLE = 'Harbour rules'

/** The text of every made sample — letters past Western European ones among them. */
export const TEST_DOCUMENT_TEXT = 'Every ship moors by noon.\n\nThe pilot on duty is Łucja Żuraw, channel 12.'

/** The text a reader finds in the `doc` sample: one of its paragraphs. */
export const TEST_DOCUMENT_DOC_TEXT = 'This is a test of reviewing'
