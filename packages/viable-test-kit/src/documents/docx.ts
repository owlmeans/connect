interface TestDocxWriter {
  /** The bytes of a Word document holding the title (its first heading) and the paragraphs. */
  write: (paragraphs: readonly string[], title?: string) => Uint8Array
}

/** A Word document by hand: its parts, stored uncompressed in one zip. */
const createTestDocxWriter = (): TestDocxWriter => {
  const TABLE = Uint32Array.from({ length: 256 }, (_, at) => {
    let value = at
    for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1

    return value
  })

  const crc32 = (bytes: Uint8Array): number => {
    let value = 0xffffffff
    for (const byte of bytes) value = TABLE[(value ^ byte) & 0xff]! ^ (value >>> 8)

    return (value ^ 0xffffffff) >>> 0
  }

  const zip = (entries: ReadonlyArray<readonly [name: string, content: string]>): Uint8Array => {
    const files: Buffer[] = []
    const directory: Buffer[] = []
    let offset = 0
    for (const [name, content] of entries) {
      const [path, data] = [Buffer.from(name), Buffer.from(content)]
      // What the local header and the directory's entry share: version, flags, method (stored), a fixed date, sizes.
      const shared = Buffer.alloc(26)
      shared.writeUInt16LE(20, 0)
      shared.writeUInt16LE(0x0800, 2)
      shared.writeUInt16LE(0x5a21, 8)
      shared.writeUInt32LE(crc32(data), 10)
      shared.writeUInt32LE(data.length, 14)
      shared.writeUInt32LE(data.length, 18)
      shared.writeUInt16LE(path.length, 22)
      const local = Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), shared, path, data])
      const tail = Buffer.alloc(14)
      tail.writeUInt32LE(offset, 10)
      directory.push(Buffer.concat([Buffer.from([0x50, 0x4b, 1, 2, 20, 0]), shared, tail, path]))
      files.push(local)
      offset += local.length
    }
    const listing = Buffer.concat(directory)
    const end = Buffer.alloc(22)
    end.writeUInt32LE(0x06054b50, 0)
    end.writeUInt16LE(entries.length, 8)
    end.writeUInt16LE(entries.length, 10)
    end.writeUInt32LE(listing.length, 12)
    end.writeUInt32LE(offset, 16)

    return new Uint8Array(Buffer.concat([...files, listing, end]))
  }

  const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
  const PACKAGE = 'http://schemas.openxmlformats.org/package/2006'
  const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  const WORD = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
  const PART = 'application/vnd.openxmlformats-officedocument.wordprocessingml'

  const escape = (text: string): string => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

  const paragraph = (text: string, style?: string): string =>
    `<w:p>${style != null ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}<w:r><w:t xml:space="preserve">${escape(text)}</w:t></w:r></w:p>`

  const write: TestDocxWriter['write'] = (paragraphs, title) => zip([
    ['[Content_Types].xml', `${XML}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>`
      + `<Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${PART}.document.main+xml"/>`
      + `<Override PartName="/word/styles.xml" ContentType="${PART}.styles+xml"/></Types>`],
    ['_rels/.rels', `${XML}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="word/document.xml"/></Relationships>`],
    ['word/_rels/document.xml.rels', `${XML}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/styles" Target="styles.xml"/></Relationships>`],
    ['word/styles.xml', `${XML}<w:styles xmlns:w="${WORD}"><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr>`
      + '<w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style></w:styles>'],
    ['word/document.xml', `${XML}<w:document xmlns:w="${WORD}"><w:body>${[
      ...(title != null ? [paragraph(title, 'Heading1')] : []), ...paragraphs.map(text => paragraph(text)),
    ].join('')}<w:sectPr/></w:body></w:document>`],
  ])

  return { write }
}

export const testDocxWriter = createTestDocxWriter()
