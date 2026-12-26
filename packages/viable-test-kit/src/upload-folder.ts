import { cp, lstat, mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { createTestDocumentKit } from './documents.js'
import type { TestDocumentFormat } from './documents/types.js'
import { TestKitMisconfigured } from './errors.js'
import { testMediaKit } from './media.js'
import {
  UPLOAD_FOLDER_DOCUMENTS, UPLOAD_FOLDER_MAKE_MAX, UPLOAD_FOLDER_MEDIA, UPLOAD_FOLDER_NAME, UPLOAD_FOLDER_NOTES, UPLOAD_FOLDER_PHOTO,
  UPLOAD_FOLDER_TEXT_CHARS,
} from './upload-folder/consts.js'
import type { TestUploadFolder, UploadFolderDocument } from './upload-folder/types.js'

/** See {@link TestUploadFolder}. */
export const makeTestUploadFolder = (dir: string): TestUploadFolder => {
  const documents = createTestDocumentKit()

  /** A file written anew — whatever stood under the name, a link included, is replaced and never written through. */
  const put = async (name: string, bytes: Uint8Array): Promise<void> => {
    const path = join(dir, name)
    await rm(path, { force: true, recursive: true })
    await writeFile(path, bytes, { flag: 'wx' })
  }

  const fill: TestUploadFolder['fill'] = async own => {
    await mkdir(dir, { recursive: true })
    for (const format of UPLOAD_FOLDER_DOCUMENTS) await put(`document.${format}`, documents.sample(format).bytes)
    for (const format of UPLOAD_FOLDER_MEDIA) await put(`sample.${format}`, testMediaKit.sample(format).bytes)
    await put(UPLOAD_FOLDER_PHOTO, testMediaKit.sample('png').bytes)
    await put(UPLOAD_FOLDER_NOTES, documents.sample('txt').bytes)
    const held = own != null ? await lstat(own).catch(() => null) : null
    if (own == null || held?.isDirectory() !== true) return
    await cp(own, dir, {
      recursive: true, force: true,
      filter: async source => {
        const entry = await lstat(source)

        return entry.isDirectory() || entry.isFile()
      },
    })
  }

  const make: TestUploadFolder['make'] = async list => {
    if (list.length > UPLOAD_FOLDER_MAKE_MAX) throw new TestKitMisconfigured(`at most ${UPLOAD_FOLDER_MAKE_MAX} documents are made at once, not ${list.length}`)
    const made = list.map(({ name, text, title }) => {
      const format = typeof name === 'string' ? UPLOAD_FOLDER_NAME.exec(name)?.[1] : undefined
      if (format == null) {
        throw new TestKitMisconfigured(`"${String(name)}" cannot be made — a plain file name ending in ${UPLOAD_FOLDER_DOCUMENTS.map(each => `.${each}`).join(', ')}`)
      }
      if (typeof text !== 'string' || text.trim() === '' || text.length > UPLOAD_FOLDER_TEXT_CHARS) {
        throw new TestKitMisconfigured(`"${name}" needs a text of 1 to ${UPLOAD_FOLDER_TEXT_CHARS} characters`)
      }

      return documents.make({ format: format as TestDocumentFormat, name, text, ...(typeof title === 'string' && title !== '' ? { title } : {}) })
    })
    await mkdir(dir, { recursive: true })
    for (const document of made) await put(document.name, document.bytes)

    return made.map(document => document.name)
  }

  const prepared: TestUploadFolder['prepared'] = async ({ make: asked, ...args }) => {
    if (asked == null) return args
    if (!Array.isArray(asked)) throw new TestKitMisconfigured('`make` is a list of documents')
    const names = await make(asked as UploadFolderDocument[])
    const files = args.files == null ? [] : Array.isArray(args.files) ? args.files as unknown[] : [args.files]

    return { ...args, files: [...files, ...names.filter(name => !files.includes(name))] }
  }

  return { dir, fill, make, prepared }
}
