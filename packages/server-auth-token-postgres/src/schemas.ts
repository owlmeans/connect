import { DateSchema } from '@owlmeans/auth'
import type { AnySchema } from 'ajv'

import { API_CLIENT_NAME_MAX } from './consts.js'

/** One row per client. */
export const ApiClientRecordSchema: AnySchema = {
  type: 'object',
  properties: {
    id: { type: 'string', format: 'uuid' },
    clientId: { type: 'string' },
    name: { type: 'string', maxLength: API_CLIENT_NAME_MAX },
    entityId: { type: 'string' },
    entitySlug: { type: 'string' },
    permissions: { type: 'array', items: { type: 'string' } },
    resources: { type: 'array', items: { type: 'string' }, nullable: true },
    secretHash: { type: 'string' },
    secretDisplay: { type: 'string' },
    createdBy: { type: 'string' },
    createdAt: DateSchema,
    updatedAt: { ...DateSchema, nullable: true },
    lastUsedAt: { ...DateSchema, nullable: true },
    expiresAt: { ...DateSchema, nullable: true },
    revokedAt: { ...DateSchema, nullable: true },
  },
  required: ['clientId', 'name', 'entityId', 'entitySlug', 'permissions', 'secretHash', 'secretDisplay', 'createdBy', 'createdAt'],
}

/** One row per exchanged token; the expired ones of a client go with its next exchange. */
export const ApiTokenRecordSchema: AnySchema = {
  type: 'object',
  properties: {
    id: { type: 'string', format: 'uuid' },
    hash: { type: 'string' },
    display: { type: 'string' },
    client: { type: 'string' },
    createdAt: DateSchema,
    expiresAt: DateSchema,
  },
  required: ['hash', 'display', 'client', 'createdAt', 'expiresAt'],
}
