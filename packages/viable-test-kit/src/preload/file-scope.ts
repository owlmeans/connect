import type { FakeModel } from '../model/types.js'
import type { FileScopedModel, TestFileOf } from './file-scope/types.local.js'

/**
 * Scope a level's fake model to test files: one process runs every file of a level against one
 * fake, and an entry marked `keep` scripts its own file only.
 */
export const makeFileScopedModel = (model: FakeModel, fileOf: TestFileOf): FileScopedModel => {
  let current: string | undefined

  const enter: FileScopedModel['enter'] = async () => {
    const file = fileOf()
    if (file == null || file === current) return
    const before = current
    current = file
    if (before != null && model.scripted) await model.reset({ file: true })
  }

  return {
    enter,
    model: {
      url: model.url,
      ...(model.key != null ? { key: model.key } : {}),
      scripted: model.scripted,
      script: async entries => {
        await enter()
        await model.script(entries)
      },
      load: async path => {
        await enter()
        await model.load(path)
      },
      release: model.release,
      calls: model.calls,
      unscripted: model.unscripted,
      reset: model.reset,
      assertScripted: model.assertScripted,
    },
  }
}
