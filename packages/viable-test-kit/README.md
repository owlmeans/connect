# @owlmeans/viable-test-kit

The test kit of an application built on the OwlMeans Viable rails.

A generated application keeps its tests in a root `tests/` folder, one folder per level (`unit`,
`integration`, `e2e`). The platform runs each level as
`bun test --preload @owlmeans/viable-test-kit/preload/<level> ./tests/<level>` with the environment
of the `TEST_ENV_TABLE` (`@owlmeans/viable-common`). This package is what those tests stand on:

- **`model`** — a scripted fake model on the generic chat-completions wire (tools, JSON-schema
  output, streamed or not) with a control API at `/__viable/{script,release,calls,reset}`. Script entries
  `{ when: { schema?, tool?, contains? }, reply, times?, held? }`; a `held` reply waits for
  `kit.model.release()` — what holds while the work still runs; an object reply is checked against the
  schema the call carries; an unscripted call answers 500 (`unscripted model call: <summary>`), is
  recorded, and fails the test after which it happened.
- **`api`** — `kit.api.as(persona).call(protocol, { params, query, body })` (`.answer(…)` — the same call with its
  HTTP status, `{ value, status }`), typed by the project's
  own protocol declarations, through the same client-entrypoint composition its web uses; a client
  names its probe organization and that organization's key (`organizationKey`). `kit.api.use(trees, app)`
  records the trees' declarations as that app's: a client given no `{ app }` calls a protocol recorded for
  exactly one other app on that app's api. `await kit.api.signedIn(persona)` signs the persona in through the
  app's own sign-in over HTTP against the test stack's sign-in service (its `VIABLE_TEST_IDENTITIES`): its calls
  carry the app's own token; `TestKitUnavailable` where the run has no test sign-in service. A session acts in
  the organization it signed in to; `await client.actIn(entitySlug)` moves it into another organization of the
  person (one the test just created) through the app's own switch and answers the client that names it.
- **`probe`** — the `Authorization: Probe …` header built from the ticket at `VIABLE_TEST_PROBE_TICKET`,
  and a probe organization's key as the test api derives it (`probeHelper.organizationKeyOf`).
- **`data`** — `kit.reset()` empties the scratch schema (`VIABLE_TEST_DB_SCHEMA`, always `test_*`;
  the migrations ledger and the auth session and cache tables stay) and runs the seed hooks.
  `kit.data.insert(table, row | rows)` writes rows straight into a table and answers them as stored,
  `kit.data.columns(table)` tells the table's shape. `kit.data.upgrade({ migrations, before })` writes data of before a
  change and starts the application's server once over it, so its migrations run on that data.
- **`jobs`** — `kit.jobs.use(queues)` then `kit.jobs.run(job, { body })`: a named job of the project's
  registry enqueued under the stack's `VALKEY_PREFIX` and awaited until the stack's worker ends it.
  `await kit.jobs.settled({ queues?, quietMs?, timeoutMs? })` waits until nothing is waiting, active or
  delayed for `quietMs` (300 ms by default) and answers `{ completed, failed }` — the wait after a call
  whose work continues in the worker.
- **`valkey`** — the store of the stack's own processes, directly: `get`, `set(key, value, { seconds? })`, `del`,
  `keys(pattern?)` and `command(name, ...args)` for any other command on data. Every key stands under the stack's
  prefix, named without it; no other prefix and nothing of the server itself is in reach.
- **`personas`** — derived from the app map, areas, tenancy and audiences: the owner, one per
  signed-in area (or audience), `other-org-member` when an area is tenanted, a second person of every
  area of ordinary people (`user-2` beside `user`: the same area, permissions and organization, another
  identity — for a rule between two ordinary people), the guest.
  `personaHelper.read(dir?, env?)` reads the tree's `tests/kit/personas.json` (and `IAM_TENANCY`) — the
  source a test stack seats its sign-in service's personas from, so a persona holds the grants the file
  declares; a platform permission (`viable--*`) is never read.
- **`iam`** — `kit.iam.through(owner)` over the app's own `api.iam.*` routes, as a really signed-in
  owner (`kit.api.signedIn`): `members()`, `memberOf(persona)`, `grant(persona, permission, resources?)`,
  `revoke(…)`, `add(persona, { owner? })`, `organization(title)`. A grant on one record, a member without
  a global grant or a second organization is set up here before the grantee signs in; the stack's
  per-test reset takes it away. `TestKitUnavailable` where the run has no test sign-in service or the
  app is not tenanted (`organization`). `kit.iam.keep()` — for a script beside a running application, never a
  test — leaves the sign-in service as it is before the tests of the process.
- **`planning`** — `kit.planning.through(client, api.planning)` over the stock `@owlmeans/planning`
  tree: `container(title, { type?, fields? })`, `stages(container, labels, { type })` (a valid flow at
  the container's layer), `card(container, { type, title, status?, fields? })`, `move(card, status)`
  (a miss names the statuses there are), `cards(container)`.
- **`upload`** — `kit.upload.through(client, uploads).send(paths | inputs, { open? })` over the stock
  `@owlmeans/upload` tree: opens a session, sends the files, seals it and answers
  `{ session, files, refs }` (`refs` — the accepted files). Like a call, it goes to the app that alone
  serves the tree; a refused step names itself, the persona and its app.
- **`documents`** — real document files with a known text, no fixture on disk: `sample('md' | 'txt' | 'html' | 'docx' |
  'doc' | 'pdf')`, `make({ format, text, title?, name? })` (all but `doc`), each with `bytes`, `text`, `upload` (for
  `kit.upload…send`) and `payload` (for `setInputFiles`); `serve(document)` answers a loopback address of it.
- **`media`** — real sound, video and picture files: `sample('mp3' | 'wav' | 'mp4' | 'webm' | 'png' | 'jpg')`, each with
  `bytes`, what it holds (`seconds`, `width`, `height`, `sound`, `title`), `upload` and `payload`.
- **`browser`** — fixed pages (viewport, locale, time zone, reduced motion), persona sign-in through
  the test IAM (cookie, `login_hint` or the persona picker; from the signed-out gate last met — a sign-in that lands
  elsewhere throws `TestKitReturnLost` with where it was expected and where it landed), the signed-in gate, the one record
  dialog, and on failure a screenshot, console and network log recorded in `artifacts.json`. The kit decides the
  cookie consent of every page it leads (`session.goto`, `signIn` — at its start and where it lands —, `signedOutGate`):
  it waits until the app's consent store settles and accepts a dialog that shows; a page that marks a settled decision
  (`<html data-consent="decided">`) returns at once. A test that decides the consent itself opts out with
  `kit.browser.open({ consent: 'ignore' })` (or `kit.browser.test(…, { consent: 'ignore' })`) for the session, or
  `session.goto(path, { consent: 'ignore' })` for one page.
- **`bot`** — a bot surface on the mock transport, and the `server-bot` mock for unit tests.

## Installation

```bash
bun add -d @owlmeans/viable-test-kit@^0.2.9
```

## Use

```ts
// tests/kit/index.ts
import { testKit } from '@owlmeans/viable-test-kit'
import { api } from '../../sources/common/src/entrypoints.js'

export const kit = testKit()
kit.api.use(api)

// tests/integration/tasks.test.ts
import { expect, test } from 'bun:test'
import { kit } from '../kit/index.js'

test(kit.criteria.name('a member lists their tasks', 'US-ABCDE', 'C1'), async () => {
  await kit.reset()
  await kit.model.script([{ when: { schema: 'TaskSummary' }, reply: { title: 'T', summary: 'S' } }])
  const tasks = await kit.api.as('user').call(api.task.list)
  expect(tasks).toHaveLength(0)
})
```

## Tests

`bun test ./tests` — offline; the data spec runs only beside a local test Postgres and the jobs and
valkey round trips beside a local test broker (`tmp/e2e/host.env`), the browser spec uses the locally
installed Chromium.

<!-- owlmeans:agent-guidance:start -->
## Agent guidance

This package ships embedded agent skills under `agent-meta/`. After installing your
`@owlmeans/*` packages, run the OwlMeans agent-skills installer to place them into
your project's skill store (`.agents/skills/`):

```sh
npx @owlmeans/agent-skills@^0.2.8
```

The embedded files are version-matched to this package release. Do not edit them
directly — they are regenerated on each publish. To contribute guidance edits,
open a PR against the source monorepo.
<!-- owlmeans:agent-guidance:end -->
