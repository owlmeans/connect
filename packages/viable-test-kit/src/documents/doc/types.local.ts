export interface TestDocWriter {
  /** The bytes of a binary Word document holding the title (its first paragraph) and the paragraphs. */
  write: (paragraphs: readonly string[], title?: string) => Uint8Array
}
