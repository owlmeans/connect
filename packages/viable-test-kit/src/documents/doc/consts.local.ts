/** Where the text starts in the main stream: right behind the header. */
export const DOC_TEXT_AT = 0x0600

/** The most characters a made document holds: what the compound file's own header can address. */
export const DOC_TEXT_LIMIT = 3_000_000

/** The names of the two streams. */
export const DOC_STREAMS = Object.freeze({ Main: 'WordDocument', Table: '1Table' })

/** The header's fields written from the text. */
export const DOC_FIB = Object.freeze({ TextEnd: 0x1c, StreamLength: 0x40, Characters: 0x4c })

/** The header's fixed short numbers: the mark, the version, the language, the flags (`1Table`, wide characters), the counts of its parts. */
export const DOC_FIB_SHORTS: ReadonlyArray<readonly [at: number, value: number]> = Object.freeze([
  [0x00, 0xa5ec], [0x02, 0x00c1], [0x06, 0x0409], [0x0a, 0x1200], [0x0c, 0x00bf], [0x20, 0x000e], [0x3e, 0x0016], [0x98, 0x005d],
] as const)

/** The piece table: its first byte, and its length for one piece. */
export const DOC_CLX = Object.freeze({ PieceTable: 2, Length: 21 })

/** The header's fixed long numbers: where the text starts, and the piece table's length (it starts the table stream). */
export const DOC_FIB_NUMBERS: ReadonlyArray<readonly [at: number, value: number]> = Object.freeze([
  [0x18, DOC_TEXT_AT], [0x01a6, DOC_CLX.Length],
] as const)

/** The compound file around the streams: sectors of 512 bytes, no stream short enough for the small ones. */
export const DOC_CFB = Object.freeze({
  Signature: Object.freeze([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
  /** The versions, the byte order, the sizes of a sector and of a small one. */
  HeaderShorts: Object.freeze([[24, 0x3e], [26, 3], [28, 0xfffe], [30, 9], [32, 6]] as const),
  SectorBytes: 512,
  EntryBytes: 128,
  StreamLeast: 4096,
  /** Where the header lists the allocation tables, and how many fit there. */
  HeaderTablesAt: 76,
  HeaderTables: 109,
  None: 0xffffffff,
  End: 0xfffffffe,
  Table: 0xfffffffd,
})
