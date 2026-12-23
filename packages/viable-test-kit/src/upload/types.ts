import type { UploadInput } from '@owlmeans/client-upload'
import type { UploadedFile, UploadOpenRequest, UploadProtocols, UploadSession } from '@owlmeans/upload'
import type { TestApiClient } from '../api/types.js'

export type { UploadInput }

/** How `send` opens its session. */
export interface TestUploadSendOptions {
  /** The open request's body (`{ expect? }`); `{}` when absent. */
  open?: UploadOpenRequest
}

/** The reference a record keeps a file by — what the app's own endpoint takes (`{ session, file }`). */
export interface TestUploadRef {
  /** The upload session's id. */
  session: string
  /** The accepted file's id (`UploadedFile.id`). */
  file: string
}

/** What one `send` left on the server. */
export interface TestUploadSent {
  /** The session, sealed. */
  session: UploadSession
  /** Every row the server decided, accepted and rejected (`status`, `reason`), in input order — an archive's entries each. */
  files: UploadedFile[]
  /** One reference per accepted file, in the order of `files`. */
  refs: TestUploadRef[]
}

/** One api client's upload session calls. */
export interface TestUploadSurface {
  /**
   * Open a session, send every file — local paths (a folder sends every regular file under it, symlinks skipped; paths
   * relative to the cwd) or ready inputs — with no client-side precheck, so the server decides every one (a refusal is a
   * rejected row, never a throw), then seal it. Throws the first failure the server answered with a status a retry
   * does not cure (or one that remained after the retries), naming the file's path; `TestKitMisconfigured` for an
   * upload tree the kit was not given (`kit.api.use`).
   */
  send: (inputs: readonly string[] | readonly UploadInput[], opts?: TestUploadSendOptions) => Promise<TestUploadSent>
}

/** Uploads under test, through the project's stock upload mount. */
export interface TestUploadKit {
  /** The upload surface of `uploads` (the project's `makeUploadProtocols` tree), called through an api client. */
  through: (client: TestApiClient, uploads: UploadProtocols) => TestUploadSurface
}
