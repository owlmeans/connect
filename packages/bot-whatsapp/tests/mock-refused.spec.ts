import { describe, expect, test } from 'bun:test'
import { BotConnectionStatus, BotTransport } from '@owlmeans/bot'
import { WHATSAPP_MOCK_REFUSED } from '../src/consts.js'
import { makeTestBot, scopeOf } from './context.js'

describe('@owlmeans/bot-whatsapp — a credential the mock refuses', () => {
  test('fails its verification as the service refuses it, and connects with another', async () => {
    const { service } = makeTestBot()
    const scope = scopeOf()
    const saved = await service.connections.save(scope, {
      platform: 'whatsapp', label: 'Guard', transport: BotTransport.Mock, credentials: { phoneNumberId: '100000000000001', accessToken: `${WHATSAPP_MOCK_REFUSED}-by-the-platform` },
    })
    await expect(service.connections.verify(scope, saved.id)).rejects.toThrow('bot:credentials-rejected:whatsapp:190')
    expect((await service.connections.get(scope, saved.id)).status).toBe(BotConnectionStatus.Failed)

    const other = await service.connections.save(scope, {
      platform: 'whatsapp', label: 'Guard', transport: BotTransport.Mock, credentials: { phoneNumberId: '100000000000001', accessToken: 'taken-by-the-platform' },
    })
    expect((await service.connections.verify(scope, other.id)).status).toBe(BotConnectionStatus.Connected)
  })
})
