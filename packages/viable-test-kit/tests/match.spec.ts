import { beforeAll, describe, expect, test } from 'bun:test'
import { matchHelper } from '../src/preload/match.js'

/** `toMatchObject` under the kit's preload: bun's verdict, and the received value left as it was. Offline. */

beforeAll(() => { matchHelper.install(); matchHelper.install() })

const saved = () => ({ id: 'team-1', name: 'Inbound Crew', helper: { id: 'h-1', nickname: 'Scout' }, links: [{ id: 'l-1' }] })
// Bun's `toEqual` accepts a matcher on the received side as well, so only the text tells them apart.
const textOf = (value: unknown): string => JSON.stringify(value)
const failure = (run: () => void): string => {
  try { run() } catch (error) { return (error as Error).message }

  return ''
}

describe('viable-test-kit — toMatchObject', () => {
  test('leaves the received value as it was, at every depth', () => {
    const record = saved()
    expect(record).toMatchObject({
      id: expect.any(String), helper: { id: expect.stringMatching(/^h/) }, links: [{ id: expect.any(String) }],
    })

    expect(textOf(record)).toBe(textOf(saved()))
  })

  test('leaves it on a mismatch and under .not, .resolves and .rejects too', async () => {
    const record = saved()
    expect(record).not.toMatchObject({ id: expect.any(String), name: 'Other' })
    expect(failure(() => { expect(record).toMatchObject({ id: expect.any(String), name: 'Other' }) })).toContain('Other')
    await expect(Promise.resolve(record)).resolves.toMatchObject({ links: [{ id: expect.any(String) }] })
    await expect(Promise.reject(record)).rejects.toMatchObject({ links: [{ id: expect.any(String) }] })

    expect(textOf(record)).toBe(textOf(saved()))
  })

  test('keeps bun\'s verdict', () => {
    const record = saved()
    expect(record).not.toMatchObject({ links: [] })
    expect(record).not.toMatchObject({ missing: undefined })
    expect(record).not.toMatchObject({ helper: { id: expect.any(Number) } })
    expect(record).not.toMatchObject({ links: [{ id: 'l-1' }, { id: 'l-2' }] })
    expect([record]).toMatchObject([{ name: 'Inbound Crew' }])
    expect(new Error('refused')).toMatchObject({ message: expect.stringContaining('refus') })
    expect({ at: new Date(0), list: [1, 2] }).toMatchObject({ at: new Date(0), list: expect.arrayContaining([2]) })
    expect(failure(() => { expect(record).not.toMatchObject({ name: 'Inbound Crew' }) })).not.toBe('')
  })

  test('counts one assertion', () => {
    expect.assertions(1)
    expect(saved()).toMatchObject({ id: expect.any(String) })
  })
})
