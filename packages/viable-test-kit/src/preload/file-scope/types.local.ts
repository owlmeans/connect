import type { FakeModel } from '../../model/types.js'

/** The test file running — `Bun.main` under `bun test` — or undefined outside one. */
export interface TestFileOf {
  (): string | undefined
}

/** The fake model the test files of one level share, with its `keep` entries scoped to a file. */
export interface FileScopedModel {
  /** The model the kit hands out: scripting first enters the file running. */
  readonly model: FakeModel
  /**
   * Run at the first contact of each test file (its first scripting, its first test): when the file
   * changed, drop the `keep` entries of the one before. A no-op within one file.
   */
  enter: () => Promise<void>
}
