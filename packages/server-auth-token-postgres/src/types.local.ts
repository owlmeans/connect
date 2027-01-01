import type { PgIndexSpec } from '@owlmeans/postgres-resource'

export type IndexList = ReadonlyArray<readonly [suffix: string, spec: PgIndexSpec]>
