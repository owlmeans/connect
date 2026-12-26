import { afterAll, describe, expect, test } from 'bun:test'
import { documentTextHelper, DocumentKind } from '@owlmeans/document-text'
import { createTestDocumentKit } from '../src/documents.js'
import { TEST_DOCUMENT_MIME, TEST_DOCUMENT_TEXT, TEST_DOCUMENT_TITLE } from '../src/documents/consts.js'
import type { TestDocument, TestDocumentFormat } from '../src/documents/types.js'
import { TestKitMisconfigured } from '../src/errors.js'

/**
 * `kit.documents` — each file is read back by the reader a target's own code uses (`@owlmeans/document-text`), so what
 * a test asserts (`text`) is what the application finds. Offline; `serve` listens on the loopback.
 */

const documents = createTestDocumentKit()
afterAll(async () => { await documents.close() })

const KINDS: Record<TestDocumentFormat, DocumentKind> = {
  md: DocumentKind.Markdown, txt: DocumentKind.Text, html: DocumentKind.Html, docx: DocumentKind.Docx, doc: DocumentKind.Doc, pdf: DocumentKind.Pdf,
}

/** What a reader finds, whitespace apart: a pdf's lines are its own. */
const plain = (text: string): string => text.replace(/[\s\u00A0]+/g, ' ').trim()
const read = async (document: TestDocument) => await documentTextHelper.read(document.bytes, { name: document.name, mime: document.mime })

describe('viable-test-kit — documents', () => {
  test.each(Object.keys(KINDS) as TestDocumentFormat[])('the %s sample is a real file holding the text it names', async format => {
    const sample = documents.sample(format)
    const found = await read(sample)

    expect(found.kind).toBe(KINDS[format])
    for (const paragraph of sample.text.split('\n\n')) expect(plain(found.text)).toContain(paragraph)
    expect(sample).toMatchObject({ format, name: `document.${format}`, mime: TEST_DOCUMENT_MIME[format] })
    expect(sample.upload).toEqual({ path: sample.name, body: sample.bytes as Uint8Array<ArrayBuffer>, size: sample.bytes.byteLength, type: sample.mime })
    expect(sample.payload).toEqual({ name: sample.name, mimeType: sample.mime, buffer: Buffer.from(sample.bytes) })
    expect(documents.sample(format)).toBe(sample)
  })

  test('every made sample carries the same title and text, letters past Western European ones included', () => {
    for (const format of ['md', 'txt', 'html', 'docx', 'pdf'] as const) {
      expect(documents.sample(format)).toMatchObject({ title: TEST_DOCUMENT_TITLE, text: TEST_DOCUMENT_TEXT })
    }
    expect(TEST_DOCUMENT_TEXT).toMatch(/[łŁŻ]/)
  })

  test('a document of a test\'s own: several scripts, characters a format escapes, a name', async () => {
    const text = 'Склад № 4 — «Північ».\n\nBolts (M6) < nuts & washers \\ 20% 😀'
    for (const format of ['md', 'txt', 'html', 'docx', 'doc', 'pdf'] as const) {
      const made = documents.make({ format, text, title: 'Опис <1>', name: `stock.${format}` })
      const found = await read(made)
      expect(made.name).toBe(`stock.${format}`)
      // Markdown escapes its own marks where the reader writes them; the words are the same.
      const words = plain(found.text.replaceAll('\\', '').replaceAll('&lt;', '<').replaceAll('&amp;', '&'))
      for (const part of ['Склад № 4 — «Північ».', 'Bolts (M6) < nuts & washers', '20% 😀']) expect(words, format).toContain(part)
    }
  })

  test.each([0, 1, 40, 3000, 40_000])('a doc of %i words is read back whole, whatever its length', async count => {
    const words = Array.from({ length: count }, (_, at) => `слово${at}`)
    const found = await read(documents.make({ format: 'doc', text: words.join(' '), title: 'Perfil — María' }))
    expect(found.kind).toBe(DocumentKind.Doc)
    expect(plain(found.text)).toBe(plain(`Perfil — María ${words.join(' ')}`))
  })

  test('a long pdf runs over several pages and loses no word', async () => {
    const words = Array.from({ length: 1500 }, (_, at) => `word${at}`)
    const found = await read(documents.make({ format: 'pdf', text: words.join(' ') }))
    expect(found.pages).toBeGreaterThan(2)
    expect(plain(found.text).split(' ').filter(word => word.startsWith('word'))).toEqual(words)
  })

  test('a text a pdf of the kit cannot hold is refused', () => {
    const text = Array.from({ length: 300 }, (_, at) => String.fromCodePoint(0x4e00 + at)).join('')
    expect(() => documents.make({ format: 'pdf', text })).toThrow(TestKitMisconfigured)
    expect(documents.make({ format: 'docx', text }).bytes.byteLength).toBeGreaterThan(0)
  })

  test('serves a document at an address of this machine until it is closed', async () => {
    const own = createTestDocumentKit()
    const page = own.sample('html')
    const url = await own.serve(page)
    const answer = await fetch(url)
    expect(answer.headers.get('content-type')).toStartWith('text/html')
    expect(new Uint8Array(await answer.arrayBuffer())).toEqual(page.bytes)
    await own.close()
    await expect(fetch(url)).rejects.toThrow()
  })
})
