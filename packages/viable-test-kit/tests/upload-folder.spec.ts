import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { lstat, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { documentTextHelper } from '@owlmeans/document-text'
import { TestKitMisconfigured } from '../src/errors.js'
import { makeTestUploadFolder } from '../src/upload-folder.js'

/**
 * The files a browser session's file dialog offers. The preview pod and the library's test host fill the same folder
 * with this helper: a sample one of them promises and the other lacks made every upload criterion unreachable in a real
 * project while the host's own runs stayed green.
 */
describe('viable-test-kit — the upload folder', () => {
  let root = ''
  beforeAll(async () => { root = await mkdtemp(join(tmpdir(), 'viable-upload-folder-')) })
  afterAll(async () => { await rm(root, { recursive: true, force: true }) })

  test('holds the samples and, over them, the project\'s own regular files', async () => {
    const [own, dir] = [join(root, 'own'), join(root, 'filled')]
    await mkdir(join(own, 'docs'), { recursive: true })
    await writeFile(join(own, 'docs', 'brief.pdf'), 'theirs')
    await writeFile(join(own, 'notes.txt'), 'their notes')
    await writeFile(join(root, 'secret.txt'), 'never offered')
    await symlink(join(root, 'secret.txt'), join(own, 'escape.txt'))

    const folder = makeTestUploadFolder(dir)
    await folder.fill(own)
    // Filled again for the next session: the same files, nothing in the way.
    await folder.fill(own)
    const names = await readdir(dir)
    expect(names).toEqual(expect.arrayContaining([
      'photo.png', 'notes.txt', 'document.pdf', 'document.docx', 'document.doc', 'document.md', 'document.txt', 'document.html',
      'sample.mp3', 'sample.wav', 'sample.mp4', 'sample.webm', 'sample.png', 'sample.jpg', 'docs',
    ]))
    expect(names).not.toContain('escape.txt')
    expect(await readFile(join(dir, 'notes.txt'), 'utf8')).toBe('their notes')
    expect(await readFile(join(dir, 'docs', 'brief.pdf'), 'utf8')).toBe('theirs')

    // A project without files of its own still has the samples.
    const bare = makeTestUploadFolder(join(root, 'bare'))
    await bare.fill(join(root, 'nowhere'))
    expect(await readdir(bare.dir)).toContain('photo.png')
  })

  test('a document is made with the text a criterion needs, in each format', async () => {
    const folder = makeTestUploadFolder(join(root, 'made'))
    const text = 'Anna Nowak\n\nSenior welder at Harbour Works, 2019 to 2024.'
    for (const format of ['md', 'txt', 'html', 'docx', 'doc', 'pdf']) {
      const name = `anna nowak.${format}`
      expect(await folder.make([{ name, text }])).toEqual([name])
      const read = await documentTextHelper.read(new Uint8Array(await readFile(join(folder.dir, name))), { name })
      expect(read.text.replace(/\s+/g, ' ')).toContain('Senior welder at Harbour Works')
    }
  })

  test('never writes outside itself or through a link, and says what it cannot make', async () => {
    const folder = makeTestUploadFolder(join(root, 'guarded'))
    for (const name of ['../out.txt', '/etc/out.txt', 'a/b.txt', '.env', 'run.sh', 'x.exe', '']) {
      expect(folder.make([{ name, text: 'x' }])).rejects.toBeInstanceOf(TestKitMisconfigured)
    }
    expect(folder.make([{ name: 'empty.txt', text: ' ' }])).rejects.toBeInstanceOf(TestKitMisconfigured)

    await mkdir(folder.dir, { recursive: true })
    await writeFile(join(root, 'outside.txt'), 'kept')
    await symlink(join(root, 'outside.txt'), join(folder.dir, 'cv.txt'))
    await folder.make([{ name: 'cv.txt', text: 'written here' }])
    expect(await readFile(join(root, 'outside.txt'), 'utf8')).toBe('kept')
    expect((await lstat(join(folder.dir, 'cv.txt'))).isSymbolicLink()).toBe(false)
  })

  test('an upload\'s arguments: made documents join the files, the rest is left as it is', async () => {
    const folder = makeTestUploadFolder(join(root, 'wire'))
    const target = { label: 'Attachment' }
    expect(await folder.prepared({ target, files: 'photo.png' })).toEqual({ target, files: 'photo.png' })
    expect(await folder.prepared({ target, make: [{ name: 'cv.md', text: 'Anna' }] })).toEqual({ target, files: ['cv.md'] })
    expect(await folder.prepared({ target, files: ['photo.png', 'cv.md'], make: [{ name: 'cv.md', text: 'Anna' }] }))
      .toEqual({ target, files: ['photo.png', 'cv.md'] })
    expect(folder.prepared({ target, make: 'cv.md' })).rejects.toBeInstanceOf(TestKitMisconfigured)
  })
})
