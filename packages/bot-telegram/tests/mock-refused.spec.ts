import { describe, expect, test } from 'bun:test'
import { BotConnectionStatus, BotTransport } from '@owlmeans/bot'
import { TELEGRAM_MOCK_REFUSED } from '../src/consts.js'
import { makeTestBot, scopeOf } from './context.js'

describe('@owlmeans/bot-telegram — a credential the mock refuses', () => {
  test('fails its verification as the service refuses it, and connects with another', async () => {
    const { service } = makeTestBot()
    const scope = scopeOf()
    const saved = await service.connections.save(scope, {
      platform: 'telegram', label: 'Guard', transport: BotTransport.Mock, credentials: { token: `${TELEGRAM_MOCK_REFUSED}-by-the-platform` },
    })
    await expect(service.connections.verify(scope, saved.id)).rejects.toThrow('bot:credentials-rejected:telegram:401')
    expect((await service.connections.get(scope, saved.id)).status).toBe(BotConnectionStatus.Failed)

    const other = await service.connections.save(scope, {
      platform: 'telegram', label: 'Guard', transport: BotTransport.Mock, credentials: { token: 'taken-by-the-platform' },
    })
    expect((await service.connections.verify(scope, other.id)).status).toBe(BotConnectionStatus.Connected)
  })
})
