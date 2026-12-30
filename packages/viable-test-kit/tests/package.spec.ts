/**
 * What the package publishes: its own skill travels with it. A generated project reads the kit's API from
 * `node_modules/@owlmeans/viable-test-kit/agent-meta/skills/viable-test-kit/SKILL.md` (linked into its
 * `.agents/linked-skills/`), so a `files` list without `agent-meta` leaves every test author with no kit guide.
 */
import { describe, expect, test } from 'bun:test'
import fs from 'node:fs/promises'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dir, '..')
const SKILL = 'agent-meta/skills/viable-test-kit/SKILL.md'

describe('@owlmeans/viable-test-kit — what is published', () => {
  test('the skill is inside the published files and names the helpers a test author needs', async () => {
    const manifest = JSON.parse(await fs.readFile(path.join(ROOT, 'package.json'), 'utf8')) as { files?: string[] }
    const published = manifest.files == null || manifest.files.some(entry => SKILL.startsWith(`${entry.replace(/\/+$/, '')}/`))
    expect(published).toBe(true)
    const skill = await fs.readFile(path.join(ROOT, SKILL), 'utf8')
    for (const name of ['kit.iam.through', 'kit.planning.through', 'kit.upload.through', 'personaHelper.read', 'settled', 'TestKitReturnLost',
      'kit.data.insert', 'columns(table)', 'kit.valkey', 'kit.iam.keep']) {
      expect(skill).toContain(name)
    }
  })
})
