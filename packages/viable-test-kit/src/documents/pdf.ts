import { TestKitMisconfigured } from '../errors.js'

/** A pdf page of A4, its margin, and the lines and characters one holds at the kit's one size. */
const PAGE = { width: 595, height: 842, margin: 60, size: 12, leading: 18, title: 16, lines: 38, chars: 84 }

/** The codes a one-byte font gives its characters: from 1 up — a pdf string keeps every one of them in hex. */
const FIRST_CODE = 1
const MAX_CHARS = 250

interface TestPdfWriter {
  /** The bytes of a pdf holding the title and the paragraphs, every character readable back. */
  write: (paragraphs: readonly string[], title?: string) => Uint8Array
}

/**
 * A pdf by hand: one Helvetica whose characters are the text's own, each mapped back to Unicode (`ToUnicode`), so a
 * reader finds the exact text in any script. For reading — a page in a script Helvetica has no letters of is not for looking at.
 */
const createTestPdfWriter = (): TestPdfWriter => {
  const hex = (value: number, digits: number): string => value.toString(16).toUpperCase().padStart(digits, '0')

  /** A UTF-16 text as hex. */
  const utf16 = (text: string): string => [...text].flatMap(char => Array.from({ length: char.length }, (_, at) => hex(char.charCodeAt(at), 4))).join('')

  const wrap = (paragraph: string): string[] => {
    const lines: string[] = []
    let line = ''
    for (const word of paragraph.split(/\s+/).filter(part => part !== '')) {
      if (line !== '' && line.length + word.length + 1 > PAGE.chars) {
        lines.push(line)
        line = word
      } else {
        line = line === '' ? word : `${line} ${word}`
      }
    }

    return line === '' ? lines : [...lines, line]
  }

  const assemble = (objects: readonly string[], info: string): Uint8Array => {
    let body = '%PDF-1.7\n'
    const offsets = objects.map((object, at) => {
      const offset = body.length
      body += `${at + 1} 0 obj\n${object}\nendobj\n`

      return offset
    })
    const start = body.length
    body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(at => `${String(at).padStart(10, '0')} 00000 n \n`).join('')}`
      + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R${info} >>\nstartxref\n${start}\n%%EOF\n`

    // Every character written is ASCII, so an offset in the text is one in the bytes.
    return new TextEncoder().encode(body)
  }

  const stream = (content: string): string => `<< /Length ${content.length} >>\nstream\n${content}\nendstream`

  const write: TestPdfWriter['write'] = (paragraphs, title) => {
    const chars = [...new Set([...`${title ?? ''}${paragraphs.join('')} `])].filter(char => !/\s/.test(char) || char === ' ')
    if (chars.length > MAX_CHARS) throw new TestKitMisconfigured(`a pdf of the kit holds ${MAX_CHARS} distinct characters, this text has ${chars.length}`)
    const code = new Map(chars.map((char, at) => [char, FIRST_CODE + at]))
    const show = (line: string): string => `<${[...line].map(char => hex(code.get(char)!, 2)).join('')}> Tj T*`

    const lines = paragraphs.flatMap((paragraph, at) => [...(at > 0 ? [''] : []), ...wrap(paragraph)])
    const pages: string[][] = []
    for (let at = 0; at < Math.max(1, lines.length); at += PAGE.lines) pages.push(lines.slice(at, at + PAGE.lines))
    const contents = pages.map((page, at) => stream([
      'BT', `${PAGE.leading} TL`, `${PAGE.margin} ${PAGE.height - PAGE.margin} Td`,
      ...(at === 0 && title != null ? [`/F1 ${PAGE.title} Tf`, show(title.replace(/\s+/g, ' ')), 'T*'] : []),
      `/F1 ${PAGE.size} Tf`, ...page.map(line => line === '' ? 'T*' : show(line)), 'ET',
    ].join('\n')))

    const last = FIRST_CODE + chars.length - 1
    const names = chars.map(char => char === ' ' ? '/space' : /[A-Za-z]/.test(char) ? `/${char}` : `/u${char.length > 1 ? '' : 'ni'}${hex(char.codePointAt(0)!, 4)}`)
    const mapped = chars.map(char => `<${hex(code.get(char)!, 2)}> <${utf16(char)}>`)
    const toUnicode = [
      '/CIDInit /ProcSet findresource begin', '12 dict begin', 'begincmap', '/CMapName /TestKit def', '/CMapType 2 def',
      '1 begincodespacerange', '<00> <FF>', 'endcodespacerange',
      ...Array.from({ length: Math.ceil(mapped.length / 100) }, (_, at) => mapped.slice(at * 100, (at + 1) * 100))
        .flatMap(part => [`${part.length} beginbfchar`, ...part, 'endbfchar']),
      'endcmap', 'CMapName currentdict /CMap defineresource pop', 'end', 'end',
    ].join('\n')

    const firstPage = 5
    const objects = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      `<< /Type /Pages /Kids [${pages.map((_, at) => `${firstPage + at * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`,
      `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /FirstChar ${FIRST_CODE} /LastChar ${last} /Widths [${chars.map(char => char === ' ' ? 278 : 556).join(' ')}]`
        + ` /Encoding << /Type /Encoding /Differences [${FIRST_CODE} ${names.join(' ')}] >> /ToUnicode 4 0 R >>`,
      stream(toUnicode),
      ...contents.flatMap((content, at) => [
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${firstPage + at * 2 + 1} 0 R >>`,
        content,
      ]),
      ...(title != null ? [`<< /Title <FEFF${utf16(title)}> >>`] : []),
    ]

    return assemble(objects, title != null ? ` /Info ${objects.length} 0 R` : '')
  }

  return { write }
}

export const testPdfWriter = createTestPdfWriter()
