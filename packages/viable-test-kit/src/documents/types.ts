import type { UploadInput } from '../upload/types.js'

// Kept as types: closed string unions, the values a test passes.
/** A format the kit writes from a given text. */
export type TestDocumentMakeFormat = 'md' | 'txt' | 'html' | 'docx' | 'doc' | 'pdf'

/** A format the kit has a sample of — the `doc` one is a genuine Word 97–2003 file. */
export type TestDocumentFormat = TestDocumentMakeFormat

/** What a made document holds. */
export interface TestDocumentInput {
  format: TestDocumentMakeFormat
  /** Paragraphs, separated by a blank line. A line longer than a pdf's page is wrapped there. */
  text: string
  /** The heading above the text, and the document's own title where the format has one. */
  title?: string
  /** The file's name; `document.<format>` when absent. */
  name?: string
}

/** A file for the browser's file chooser, as `setInputFiles` takes it. */
export interface TestDocumentPayload {
  name: string
  mimeType: string
  buffer: Buffer
}

/** One document file and what it says. */
export interface TestDocument {
  format: TestDocumentFormat
  name: string
  mime: string
  bytes: Uint8Array
  /** Text the file holds word for word — whoever reads it finds these paragraphs. */
  text: string
  title?: string
  /** The file for `kit.upload.through(...).send([...])`. */
  upload: UploadInput
  /** The file for `page.locator('input[type="file"]').setInputFiles(...)`. */
  payload: TestDocumentPayload
}

/** Document files under test: real ones, made in the test process — a test needs no fixture on disk. */
export interface TestDocumentKit {
  /** A ready file of the format with a known text; the same bytes on every call. */
  sample: (format: TestDocumentFormat) => TestDocument
  /** A file of the format holding the given text. Throws `TestKitMisconfigured` for a text a pdf of the kit cannot hold (over 250 distinct characters) or one of millions of characters as a doc. */
  make: (input: TestDocumentInput) => TestDocument
  /**
   * The document behind a web address of this machine, until `close`. An application of the test stack reads it (its
   * document helper admits a loopback address there, and only there); any other one refuses the address.
   */
  serve: (document: TestDocument) => Promise<string>
  /** Take every served address down. */
  close: () => Promise<void>
}
