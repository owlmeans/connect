import { expect } from 'bun:test'
import type { MatchHelper, MatcherScope, MatcherVerdict } from './match/types.js'

interface NativeMatcher { (this: unknown, expected: unknown): void }

type Bag = Record<string, unknown>

const isPlain = (value: unknown): value is Bag => {
  if (value == null || typeof value !== 'object') return false
  const proto: unknown = Object.getPrototypeOf(value)

  return proto === Object.prototype || proto === null
}

export const createMatchHelper = (): MatchHelper => {
  let installed = false

  /** The received value holds everything the expected one names: lists by length, records by key. */
  const holds = (scope: MatcherScope, received: unknown, expected: unknown): boolean => {
    if (Array.isArray(expected)) {
      return Array.isArray(received) && received.length === expected.length
        && expected.every((entry, index) => holds(scope, received[index], entry))
    }
    if (!isPlain(expected)) return scope.equals(received, expected)

    return received != null && typeof received === 'object'
      && Object.keys(expected).every(key => key in received && holds(scope, (received as Bag)[key], expected[key]))
  }

  /** What bun's own matcher may overwrite, as the steps that put it back. */
  const kept = (received: unknown, expected: unknown, seen: Set<unknown> = new Set()): (() => void)[] => {
    if (received == null || typeof received !== 'object') return []
    if (expected == null || typeof expected !== 'object' || seen.has(expected)) return []
    seen.add(expected)
    const bag = received as Bag

    return Object.keys(expected).filter(key => key in bag).flatMap(key => {
      const value = bag[key]

      return [...kept(value, (expected as Bag)[key], seen), () => { if (bag[key] !== value) bag[key] = value }]
    })
  }

  const install: MatchHelper['install'] = () => {
    if (installed) return
    installed = true
    const native = (Object.getPrototypeOf(expect(null)) as { toMatchObject: NativeMatcher }).toMatchObject

    function toMatchObject(this: MatcherScope, received: unknown, expected: unknown): MatcherVerdict {
      const matched = (): MatcherVerdict => ({ pass: true, message: () => 'The value matches, and the test says it must not' })
      if (isPlain(expected) && holds(this, received, expected)) return matched()
      // Bun's own matcher has the last word on a mismatch, and words it.
      const restore = kept(received, expected)
      try {
        native.call(expect(received), expected)

        return matched()
      } catch (error) {
        const { message } = error as Error

        return { pass: false, message: () => message }
      } finally {
        for (const back of restore) back()
      }
    }

    expect.extend({ toMatchObject } as unknown as Parameters<typeof expect.extend>[0])
  }

  return { install }
}

export const matchHelper = createMatchHelper()
