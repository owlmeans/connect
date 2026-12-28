import { TestKitMisconfigured } from '../errors.js'
import {
  DOC_CFB, DOC_CLX, DOC_FIB, DOC_FIB_NUMBERS, DOC_FIB_SHORTS, DOC_STREAMS, DOC_TEXT_AT, DOC_TEXT_LIMIT,
} from './doc/consts.local.js'
import type { TestDocWriter } from './doc/types.local.js'

/**
 * A binary Word document (97–2003) by hand: the text and its piece table in the two streams of a compound file. A
 * reader finds the words; it keeps no styles, so it is a document for an application's reader, not one to open in Word —
 * the genuine file is the kit's sample.
 */
export const createTestDocWriter = (): TestDocWriter => {
  const tooLong = (length: number): TestKitMisconfigured =>
    new TestKitMisconfigured(`a doc of the kit holds ${DOC_TEXT_LIMIT} characters, this text needs ${length}`)

  const padded = (bytes: Buffer, unit: number, least = 0): Buffer =>
    Buffer.concat([bytes, Buffer.alloc(Math.max(least, Math.ceil(bytes.length / unit) * unit) - bytes.length)])

  /** The main stream: the header naming where the text and its pieces are, then the text. */
  const mainOf = (text: string): Buffer => {
    const words = Buffer.from(text, 'utf16le')
    const header = Buffer.alloc(DOC_TEXT_AT)
    for (const [at, value] of DOC_FIB_SHORTS) header.writeUInt16LE(value, at)
    for (const [at, value] of DOC_FIB_NUMBERS) header.writeUInt32LE(value, at)
    header.writeUInt32LE(DOC_TEXT_AT + words.length, DOC_FIB.TextEnd)
    header.writeUInt32LE(DOC_TEXT_AT + words.length, DOC_FIB.StreamLength)
    header.writeUInt32LE(text.length, DOC_FIB.Characters)

    return Buffer.concat([header, words])
  }

  /** The table stream: one piece, the whole text, two bytes a character. */
  const piecesOf = (text: string): Buffer => {
    const table = Buffer.alloc(DOC_CLX.Length)
    table.writeUInt8(DOC_CLX.PieceTable, 0)
    table.writeUInt32LE(DOC_CLX.Length - 5, 1)
    table.writeUInt32LE(text.length, 9)
    table.writeUInt32LE(DOC_TEXT_AT, 15)

    return table
  }

  /** One directory entry: a name, what it is, its neighbours and where its bytes start. */
  const entryOf = (entry: { name: string, type: number, left?: number, child?: number, start: number, size: number }): Buffer => {
    const made = Buffer.alloc(DOC_CFB.EntryBytes)
    made.write(entry.name, 0, 'utf16le')
    made.writeUInt16LE((entry.name.length + 1) * 2, 64)
    made.writeUInt8(entry.type, 66)
    made.writeUInt8(1, 67)
    made.writeUInt32LE(entry.left ?? DOC_CFB.None, 68)
    made.writeUInt32LE(DOC_CFB.None, 72)
    made.writeUInt32LE(entry.child ?? DOC_CFB.None, 76)
    made.writeUInt32LE(entry.start, 116)
    made.writeUInt32LE(entry.size, 120)

    return made
  }

  /** The compound file of the two streams, each long enough to live in whole sectors. */
  const fileOf = (main: Buffer, pieces: Buffer): Buffer => {
    const sector = DOC_CFB.SectorBytes
    const streams = [main, pieces].map(bytes => padded(bytes, sector, DOC_CFB.StreamLeast))
    const counts = streams.map(bytes => bytes.length / sector)
    const held = 1 + counts[0]! + counts[1]!
    const perTable = sector / 4
    let tables = 1
    while (tables * perTable < held + tables) tables++
    if (tables > DOC_CFB.HeaderTables) throw tooLong(main.length)

    // The sectors in order: the allocation tables, the directory, the main stream, the table stream.
    const starts = [tables + 1, tables + 1 + counts[0]!]
    const table = Buffer.alloc(tables * sector, 0xff)
    for (let at = 0; at < tables; at++) table.writeUInt32LE(DOC_CFB.Table, at * 4)
    table.writeUInt32LE(DOC_CFB.End, tables * 4)
    starts.forEach((start, stream) => {
      for (let at = 0; at < counts[stream]!; at++) table.writeUInt32LE(at + 1 === counts[stream] ? DOC_CFB.End : start + at + 1, (start + at) * 4)
    })

    const header = Buffer.alloc(sector, 0xff)
    header.fill(0, 0, DOC_CFB.HeaderTablesAt)
    header.set(DOC_CFB.Signature, 0)
    for (const [at, value] of DOC_CFB.HeaderShorts) header.writeUInt16LE(value, at)
    header.writeUInt32LE(tables, 44)
    header.writeUInt32LE(tables, 48)
    header.writeUInt32LE(DOC_CFB.StreamLeast, 56)
    header.writeUInt32LE(DOC_CFB.End, 60)
    header.writeUInt32LE(DOC_CFB.End, 68)
    for (let at = 0; at < tables; at++) header.writeUInt32LE(at, DOC_CFB.HeaderTablesAt + at * 4)

    const directory = Buffer.concat([
      entryOf({ name: 'Root Entry', type: 5, child: 1, start: DOC_CFB.End, size: 0 }),
      entryOf({ name: DOC_STREAMS.Main, type: 2, left: 2, start: starts[0]!, size: streams[0]!.length }),
      entryOf({ name: DOC_STREAMS.Table, type: 2, start: starts[1]!, size: streams[1]!.length }),
      entryOf({ name: '', type: 0, start: 0, size: 0 }),
    ])

    return Buffer.concat([header, table, directory, ...streams])
  }

  const write: TestDocWriter['write'] = (paragraphs, title) => {
    // A paragraph ends with a carriage return; a line break inside one is a vertical tab.
    const text = [...title != null ? [title] : [], ...paragraphs].map(part => `${part.replace(/\r?\n/g, '\v')}\r`).join('')
    if (text.length > DOC_TEXT_LIMIT) throw tooLong(text.length)

    return new Uint8Array(fileOf(mainOf(text), piecesOf(text)))
  }

  return { write }
}

export const testDocWriter = createTestDocWriter()
