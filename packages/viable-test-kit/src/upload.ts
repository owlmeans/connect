import { TestKitMisconfigured } from './errors.js'
import type { TestUploadKit, TestUploadRef, TestUploadSurface, UploadInput } from './upload/types.js'

/**
 * The upload part: one session per `send` through `@owlmeans/client-upload` over the project's own upload tree —
 * open, file, seal — on the client context of an api client. The upload packages load on the first `send` only.
 */
export const createTestUploadKit = (): TestUploadKit => {
  const through: TestUploadKit['through'] = (client, uploads): TestUploadSurface => {
    const isPaths = (inputs: readonly string[] | readonly UploadInput[]): inputs is readonly string[] =>
      inputs.every(input => typeof input === 'string')

    /** A refused step says which one it was, of whom and by which app: a bare status names none of them. */
    const named = async <T>(step: string, alias: string, act: () => Promise<T>): Promise<T> => {
      try {
        return await act()
      } catch (error) {
        if (error instanceof Error) error.message = `${step} (${alias}, as ${client.persona ?? 'a guest'} signed in to app ${client.app}): ${error.message}`
        throw error
      }
    }

    const send: TestUploadSurface['send'] = async (inputs, opts = {}) => {
      const [{ makeUploadClient }, { uploadPathHelper }, { UploadedFileStatus }] = await Promise.all([
        import('@owlmeans/client-upload'), import('@owlmeans/client-upload/node'), import('@owlmeans/upload'),
      ])
      // The app that serves the tree, as a call of it has it: a persona of another app met a bare 404 there (US-DX6BF C3).
      const context = await client.context(uploads.open)
      const missing = [uploads.open, uploads.file, uploads.seal].find(protocol => !context.hasEntrypoint(protocol.alias))
      if (missing != null) {
        throw new TestKitMisconfigured(`entrypoint ${missing.alias} is not in the protocols the kit was given for app ${client.app} (kit.api.use(...))`)
      }
      const files = isPaths(inputs) ? await uploadPathHelper.fromPaths([...inputs]) : [...inputs]
      const uploader = makeUploadClient(context, uploads)
      const opened = await named('opening an upload session', uploads.open.alias, async () => await uploader.open(opts.open ?? {}))
      // The server decides every file: a refusal is a rejected row the test reads, never a file the client held back.
      const results = await uploader.upload(opened.id, files, { precheck: false, session: opened })
      const failed = results.find(result => result.error != null)
      if (failed != null) {
        const error = failed.error instanceof Error ? failed.error : new Error(String(failed.error))
        error.message = `uploading "${failed.path}"${failed.status != null ? ` answered ${failed.status}` : ' failed'}: ${error.message}`
        throw error
      }
      const session = await named('sealing the upload session', uploads.seal.alias, async () => await uploader.seal(opened.id))
      const rows = results.flatMap(result => result.files)
      const refs = rows.filter(row => row.status === UploadedFileStatus.Accepted)
        .map((row): TestUploadRef => ({ session: session.id, file: row.id }))

      return { session, files: rows, refs }
    }

    return { send }
  }

  return { through }
}

export const testUploadKit = createTestUploadKit()
