/** A document to put into the folder: its format is its name's extension. */
export interface UploadFolderDocument {
  /** `cv.docx` — a plain file name ending in `.md`, `.txt`, `.html`, `.docx`, `.doc` or `.pdf`. */
  name: string
  /** What the document says; paragraphs separated by a blank line. */
  text: string
  /** The heading above the text. */
  title?: string
}

/**
 * The folder a browser session's file dialog chooses from: the kit's samples, the project's own test files, and
 * documents made on the spot — real files of their format, all outside the project's sources.
 */
export interface TestUploadFolder {
  /** Where it is, absolute as given. */
  readonly dir: string
  /**
   * Put the samples there (`document.<format>`, `sample.<format>`, `photo.png`, `notes.txt`), then the regular files of
   * `own` — the project's `tests/fixtures/files` — over them; a missing `own` adds nothing, a symbolic link is never followed.
   */
  fill: (own?: string) => Promise<void>
  /** Write each document under its name, replacing one of that name; the names. Throws `TestKitMisconfigured` for a name or a text it cannot write. */
  make: (documents: readonly UploadFolderDocument[]) => Promise<string[]>
  /**
   * The arguments of a session's `upload` action with its `make` documents written and named among `files` — what the
   * session itself understands. Arguments without `make` come back as they are.
   */
  prepared: (args: Record<string, unknown>) => Promise<Record<string, unknown>>
}
