import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { gunzipSync } from 'node:zlib'

import { TEST_DOCUMENT_DOC_TEXT, TEST_DOCUMENT_MIME, TEST_DOCUMENT_TEXT, TEST_DOCUMENT_TITLE } from './documents/consts.js'
import { DOC_SAMPLE } from './documents/doc.local.js'
import { testDocWriter } from './documents/doc.js'
import { testDocxWriter } from './documents/docx.js'
import { testPdfWriter } from './documents/pdf.js'
import type { TestDocument, TestDocumentFormat, TestDocumentInput, TestDocumentKit } from './documents/types.js'

/** See {@link TestDocumentKit}: every format written in the process; the binary Word sample is kept as a genuine file. */
export const createTestDocumentKit = (): TestDocumentKit => {
  const samples = new Map<TestDocumentFormat, TestDocument>()
  const servers = new Set<Server>()

  const documentOf = (format: TestDocumentFormat, bytes: Uint8Array, text: string, given: { title?: string, name?: string } = {}): TestDocument => {
    const [mime, name] = [TEST_DOCUMENT_MIME[format], given.name ?? `document.${format}`]

    return {
      format, name, mime, bytes, text,
      ...(given.title != null ? { title: given.title } : {}),
      upload: { path: name, body: bytes as Uint8Array<ArrayBuffer>, size: bytes.byteLength, type: mime },
      payload: { name, mimeType: mime, buffer: Buffer.from(bytes) },
    }
  }

  const escape = (text: string): string => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

  const bytesOf = ({ format, text, title }: TestDocumentInput): Uint8Array => {
    const paragraphs = text.split(/\n[ \t]*\n/).map(part => part.trim()).filter(part => part !== '')
    const encode = (value: string): Uint8Array => new TextEncoder().encode(value)
    switch (format) {
      case 'md': return encode(`${title != null ? `# ${title}\n\n` : ''}${text}\n`)
      case 'txt': return encode(`${title != null ? `${title}\n\n` : ''}${text}\n`)
      case 'html': return encode(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escape(title ?? '')}</title></head><body><main><article>`
        + `${title != null ? `<h1>${escape(title)}</h1>` : ''}${paragraphs.map(part => `<p>${escape(part)}</p>`).join('')}</article></main></body></html>`)
      case 'docx': return testDocxWriter.write(paragraphs, title)
      case 'doc': return testDocWriter.write(paragraphs, title)
      case 'pdf': return testPdfWriter.write(paragraphs, title)
    }
  }

  const make: TestDocumentKit['make'] = input => documentOf(input.format, bytesOf(input), input.text, input)

  const sample: TestDocumentKit['sample'] = format => {
    const held = samples.get(format)
    if (held != null) return held
    const made = format === 'doc'
      ? documentOf('doc', new Uint8Array(gunzipSync(Buffer.from(DOC_SAMPLE, 'base64'))), TEST_DOCUMENT_DOC_TEXT)
      : make({ format, text: TEST_DOCUMENT_TEXT, title: TEST_DOCUMENT_TITLE })
    samples.set(format, made)

    return made
  }

  const serve: TestDocumentKit['serve'] = async document => {
    const server = createServer((_request, response) => {
      response.writeHead(200, { 'content-type': document.mime.startsWith('text/') ? `${document.mime}; charset=utf-8` : document.mime, 'content-length': document.bytes.byteLength })
      response.end(document.bytes)
    })
    await new Promise<void>((resolve, reject) => { server.once('error', reject).listen(0, '127.0.0.1', resolve) })
    // A served document never holds the test process open.
    server.unref()
    servers.add(server)

    return `http://127.0.0.1:${(server.address() as AddressInfo).port}/${encodeURIComponent(document.name)}`
  }

  const close: TestDocumentKit['close'] = async () => {
    await Promise.all([...servers].map(async server => await new Promise<void>(resolve => {
      server.close(() => { resolve() })
      server.closeAllConnections()
    })))
    servers.clear()
  }

  return { sample, make, serve, close }
}
