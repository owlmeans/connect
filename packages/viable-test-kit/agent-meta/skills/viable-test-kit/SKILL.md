---
name: viable-test-kit
description: How to use @owlmeans/viable-test-kit (OwlMeans connect) — the public test kit of a generated application on the OwlMeans Viable rails, in its tests/<level> folders. testKit() and makeTestKit (the level's environment by the TEST_ENV_TABLE names), the preloads ./preload/{unit,integration,e2e}, the scripted fake model on the chat-completions wire (startFakeModel, the ./model subpath), api (calls typed by the project's protocols as a persona through the probe header, on the api of the app a protocol is registered for; kit.api.signedIn — a persona signed in for real through the app's own sign-in over HTTP, TestKitUnavailable where no test sign-in service runs), probe (organization keys), data (scratch-schema reset, seeds; insert and columns — rows written straight into a table), jobs (a named job on the stack's worker; settled — the queues gone quiet), valkey (the stack's key-value store, read and written directly under its own prefix), personas (personaHelper.read — the tree's personas.json), iam (kit.iam.through(owner) — members, grants, organizations through the seed's own api.iam.*; keep — no reset of the sign-in service before this process's tests), planning (kit.planning.through — containers, stages, cards, moves over the stock planning tree), upload (kit.upload.through — a sealed session over the stock upload tree), documents (kit.documents.sample / make / serve — real md, txt, html, docx, doc and pdf files with a known text), media (kit.media.sample — real mp3, wav, mp4, webm, png and jpg files with known facts), browser (persona sign-in through the test IAM, the return to the gate — TestKitReturnLost, identities, failure artifacts), bot (the mock transport) and criteria-tagged names. Use when writing, generating or running a target's tests, or preparing their environment.
user-invocable: false
---
<!-- AUTO-GENERATED — do not edit. Regenerate via sync-agent-meta. -->

# @owlmeans/viable-test-kit

**Install:** `bun add -d @owlmeans/viable-test-kit@^0.2.9` (dev dependency only)

The ONE viable testing package a generated project installs (the template's root dev dependency,
viable-common's `TARGET_TEST_KIT_PACKAGE`), so it is public and lives in `connect`. It depends on
common only (`viable-common`, `test-ui`, …) — never on the platform's private test packages: the IAM
mock (`@owlmeans/test-iam`) and the agent's browser sessions (`@owlmeans/viable-browser-session`) are
`internal`'s. What the kit and the mock must agree on is viable-common's `testing/consts.ts`
(`TEST_IAM_PERSONA_COOKIE`, `TEST_OWNER_PERSONA` = `OWNER_PERSONA`, `TEST_DISPATCHER_PATH` =
`DISPATCHER_SEGMENT`, `ADMIN_PERMISSION`) and its `TestIdentity` file shape; the kit against the real
mock is proven by the platform (`sources/publisher/tests/test-kit-iam.spec.ts`), never here.

A generated application keeps its tests in a root `tests/` folder, one folder per level (`unit`,
`integration`, `e2e`). The executor runs each level as
`bun test --preload @owlmeans/viable-test-kit/preload/<level> ./tests/<level>` with the environment
of `TEST_ENV_TABLE` (`@owlmeans/viable-common`); this package is what those tests import. The
application's own `tests/kit/index.ts` exports `kit = testKit()` and binds the project's protocols.

```ts
// tests/kit/index.ts
import { testKit } from '@owlmeans/viable-test-kit'
import { appProtocols } from 'task-board-common' // the project's common package (its protocol declarations)

export const kit = testKit()
kit.api.use(appProtocols)

// tests/integration/tasks.test.ts
import { expect, test } from 'bun:test'
import { kit } from '../kit/index.js'
import { appProtocols } from 'task-board-common'

test(kit.criteria.name('a member lists their tasks', 'US-ABCDE', 'C1'), async () => {
  await kit.reset()
  await kit.model.script([{ when: { schema: 'TaskSummary' }, reply: { title: 'T', summary: 'S' } }])
  expect(await kit.api.as('user').call(appProtocols.task.list)).toHaveLength(0)
})
```

## The kit and its environment

`testKit()` answers the kit the level's preload seated (`testKitRegistry`); without a preload a
unit-level kit read from `process.env` is seated on first use. `makeTestKit({ level?, env?, model?,
protocols?, personas?, data? })` builds one directly. `testEnvHelper.read(level)` reads every
`TestEnv` variable the process carries; `missing` names those the table gives the level and the
process lacks, and a module that needs one refuses naming the variable (`TestKitMisconfigured`).
A blank value is unset everywhere: `testEnvHelper.value(name)` reads one variable that way — a module
reading the environment itself goes through it.

| Variable | Read as |
|---|---|
| `VIABLE_MODEL_URL`, `VIABLE_MODEL_KEY` | the model endpoint and its per-run token (never a provider key) |
| `VIABLE_TEST_APPS` | the test stack's apps `{ name, webUrl, apiUrl }` (a JSON list or `{ apps }`); `testEnvHelper.app(apps, name?)` picks the named one, else the stack's FIRST — the app the run is about, which the stack lists first (`main` when a run names none) |
| `VIABLE_TEST_PROBE_TICKET` | the probe ticket's path |
| `VIABLE_TEST_IDENTITIES` | the personas' sign-in identities file (integration and e2e; absent where no test sign-in service runs) |
| `VIABLE_TEST_DB_SCHEMA` | the level's scratch schema (`test_<level>`) |
| `VIABLE_TEST_ARTIFACTS` | where a failing test leaves its artifacts (default `.viable/artifacts`) |
| `VIABLE_CHROMIUM_ARGS` | the staged browser's flags, split on whitespace |
| `VIABLE_TEST_STACK` | `1` on the stack's processes and on a job run against it — what the APPLICATION reads to stay inside the stack (a bot connection on the mock transport); the kit itself does not branch on it |

A job against a stack also receives the tree's `DATABASE_URL` and `VALKEY_URL` and the stack's own
`VALKEY_PREFIX` — what `data`, `jobs` and `valkey` connect with.

The kit: `level`, `env`, `model`, `probe`, `api`, `data`, `jobs`, `valkey`, `browser`, `bot`, `iam`, `planning`, `upload`, `documents`, `media`, `criteria`,
`personas()`, `usePersonas(list | source)`, `persona(key)` (throws naming the keys there are),
`reset()` (= `data.reset()`), `signIn(page, persona)`, `close()` (database, broker, store, served documents and browser; the
model belongs to whoever started it).

## Preloads

`./preload/unit`, `./preload/integration`, `./preload/e2e` each run `preloadHelper.install(level)`
before any test file loads:

1. Settle the model: no `VIABLE_MODEL_URL` → serve a fake on a free port and set `VIABLE_MODEL_URL` /
   `VIABLE_MODEL_KEY` for the code under test; a loopback URL → serve the fake on its port, or reach
   the one another process serves through its control API; a non-loopback URL is a relay (proxied
   mode) → a handle that refuses scripting; a port held by something that is not a fake → the same
   refusing handle, with the reason.
2. Seat the kit; for e2e, create the artifacts directory.
3. At each test file's first contact (its first `script`/`load`, else its first test): when the file
   changed, the file-boundary reset (`reset({ file: true })`) drops the `keep` entries of the file
   before — every file of a level runs in one process against one fake.
4. After every test: `model.assertScripted()`, then the per-test reset (`reset({ test: true })`).
5. After the run: close the kit and stop a fake this process serves.

Every level also gets the kit's own `toMatchObject` (`preload/match.ts`, `matchHelper.install`): bun's
writes each asymmetric matcher of the expected value into the RECEIVED one, so after
`expect(saved).toMatchObject({ id: expect.any(String) })` a test that went on to send `saved.id` sent
`[object ExpectAny]` and the server refused a correct call. The verdict, the message and the assertion
count stay bun's. No other matcher does it. In a suite that runs without a preload, read the value out
before asserting on it — and never prove it with `toEqual`, which accepts a matcher on the received side.

## The fake model

`startFakeModel({ port?, host?, key? })` serves a scripted model on the generic chat-completions wire
(`/v1/chat/completions`, `/v1/models`; tools, JSON-schema output, streamed or not) with the control
API `/__viable/{script,release,calls,reset}`; `connectFakeModel({ url, key? })` is a handle on one another
process serves. The `./model` subpath carries the model alone, without playwright or pg — import it
from there in a process that needs only the fake (a host, an executor).

A script entry is `{ when?: { schema?, tool?, contains? }, reply, times?, check?, keep?, held? }`:

- **Matching.** Every condition given must hold; an entry with none answers any call. Of the entries
  that hold, the MOST SPECIFIC answers — more kinds of condition, then `schema` before `tool` before
  `contains`, then more text pieces; the earlier entry among equals. `schema` names the call's
  JSON-schema response format, the tool it forces, or a declared tool when some tool is required.
- **Replies.** Text; `{ toolCalls: [{ name, args?, id? }], content? }`; or any other object — the
  structured answer, sent the way the call asked for it and checked against its schema. Tool-call
  arguments are checked against the declared parameters unless `check: false`.
- `times` — calls it answers (default 1, or `Infinity`); `keep` — survives the per-test reset: a
  script for its own test file, dropped when the next file starts (`reset({ file: true })`, which keeps
  the recorded calls for the next assertion; with no option `reset()` drops everything).
- **`held: true` — the model that has not answered yet.** The call is taken and recorded, its reply waits for
  `await kit.model.release()`: every held reply scripted so far goes, also to a call that comes later, and it answers
  how many calls were waiting. It is how a test shows what holds WHILE the work runs — a request answered at once, a
  record still pending, a screen that lets the person go on — without a wait it guesses at. A reset or the server's stop
  lets go too, so nothing waits into the next test.

```ts
await kit.model.script([{ when: { schema: 'LetterDraft' }, reply: { text: 'Dear all' }, held: true }])
const { status, value } = await user.answer(appProtocols.letter.draft, { body: { to: 'all' } })
expect([status, value.state]).toEqual([202, 'pending'])
await kit.model.release()
// … then wait for the record to be ready, as for any job
```

- **Fixtures.** `model.load(path)` / `scriptFixtureHelper.read(path)` read
  `tests/fixtures/llm/<card>.<scenario>.json` (relative to the cwd): a list of entries or `{ entries }`;
  anything else throws `FakeModelScriptError`.
- **Refusals.** No matching entry → 500 `unscripted model call: <summary>`; a reply that does not fit
  the schema → 500; a wrong key → 401; a malformed request → 400; an unserved path → 404. Every call
  is recorded (`calls()`, at most 1,000; a byte-identical client retry is marked `retryOf`);
  `unscripted()` lists the unmatched ones without retries; `assertScripted()` throws naming every
  call refused as unscripted, schema-mismatched, malformed or unauthorized since the last assertion —
  so the preload fails the test after which it happened.
- A relay handle (`scripted: false`) refuses `script` / `load` with `TestKitMisconfigured`, records
  nothing and asserts nothing.

## api and probe

`kit.api.as(persona, { app?, organization?, permissions?, visitKey? }).call(protocol, { params, query, body })`
calls the project's own protocol declarations, typed by them, through the same client-entrypoint
composition its web uses; `kit.api.guest()` calls without authentication, and a persona that is not
signed in acts as a guest. `client.answer(protocol, …)` is the same call answering `{ value, status }` — the HTTP status
(200, 201, 202, 204) beside the body, for an endpoint that promises one; a refused call rejects as `call` does.

**Visits.** A guest client is ONE visitor: it mints a visitor's key and sends it in `x-visit-key` with every call, as
the project's web does, so an endpoint that asks `visitOf(request).requireVisitKey()` answers it. Two `guest()` clients
are two visitors. `client.visitKey` is that key; `guest({ visitKey })` is the same visitor again, and
`as(persona, { visitKey })` is the person that visitor signed in as — how a test covers the claim of a visit's records.
A signed-in client given none sends none, and a call whose request states the header itself keeps it.

Authentication is the probe header: `createProbeGuard` registers under
every guard alias the bound protocols name, so every guarded call carries
`Authorization: Probe <secret> <profile id> <organization> <permissions|->`. `kit.api.use(trees, app?)`
binds trees for one app or every app; a protocol the kit was not given for the app a call goes to throws
`TestKitMisconfigured` naming the alias, that app and the apps the protocol is registered for.

**Apps.** `use(trees, app)` records each declaration of the trees as that app's, by the declaration OBJECT
(two apps' trees reuse alias strings — each app's tree is stamped from main's); `use(trees)` with no app
records nothing and erases no record made before. A client's app is `{ app }` when given, else the
persona's app, else the stack's first (`main`). A client given `{ app }` sends EVERY call there. A client
given none sends a call of a declaration recorded for exactly ONE other app to that app's api — same
persona, organization and permissions; a declaration recorded for its own app, for several apps or for
none stays on the client's app. `client.app` stays the client's own app; a refused call's message
(`api:client:status:<n> (<METHOD> <url> — <alias>, as <persona> on app <app>[; registered for app <apps>])`)
names the app it went to. A project split into apps registers main's tree for every app and as `main`, and
each other app's tree with its app:

```ts
// tests/kit/index.ts of a project split into apps (the platform writes the registrations)
import { appProtocols } from 'task-board-common'
// `checkinProtocols`: the `appProtocols` the shared package's branch of the `checkin` app exports

kit.api.use(appProtocols)
kit.api.use(appProtocols, 'main')
kit.api.use(checkinProtocols, 'checkin')

// a test: no `use`, no `{ app }` — checkin's protocol reaches checkin's api as the persona
await kit.api.as('user').call(checkinProtocols.api.shift.list)
```
A client names the organization it acts in and that organization's KEY — `client.organization`,
`client.organizationKey` (null for a guest) — and `kit.api.organizationKeyOf(organization = 'probe')`
gives any probe organization's key: what the organization column of the rows its calls write holds.

`probeHelper` reads the ticket at `VIABLE_TEST_PROBE_TICKET` (`{ secret, expiresAt }`; null when
missing, malformed, too short or expired), maps a persona key to its profile `email-otp:probe-<key>`
and builds the header; `makeProbeIdentity(path)` re-reads the ticket per call. Organizations are
`probe` and `probe-other`; `probeHelper.organizationKeyOf(slug)` is the KEY the test api gives one,
exactly as the template's probe derives it — `PROBE_KEY_PREFIX` (`probekey`) and the first
`PROBE_KEY_HASH_CHARS` (16) hex digits of the slug's sha-256 (`probe` → `probekeyba9c736f19e7f60b`).
An organization's key is never read back from a row: it is known before the first call. `probe` and `probe-other`
are the KIT's names for the two organizations: the stack's sign-in service lists each under its own slug and its own
name (the platform's stack: `test-org` "Test Organization", `test-other-org` "Other Test Organization"). A test reads
a slug off a signed-in client (`client.organization`) and a name off the app's own directory answer — it never writes
`probe-other` where the app answers what the sign-in service holds, and never a slug where the app shows a name.

**Signed in for real.** `await kit.api.signedIn(persona, { app?, visitKey? })` signs the persona in through the app's
OWN sign-in over HTTP (`api/session.ts`, `testSessionHelper`) and answers a `TestSignedInClient`: the app api's
`POST /authenticate/oidc/init` with the entity its web sends (`TEST_SIGN_IN_ENTITY`, client-auth's `DEFAULT_ENTITY`),
the sign-in service's authorize and interaction chosen by the identity's `loginHint` and persona cookie (a cookie jar
for that service alone, never a page), the callback, then `POST /authenticate/oidc/process` with the callback's
parameters and the init address. Its calls go to that app's api only — the app `{ app }` names, else the persona's own
(the app its area belongs to: the owner's is the app of the admin area), so a test of main's endpoints signs in with
`{ app: 'main' }`. A client given no app refuses, before sending, a call of a declaration registered only for other
apps (`TestKitMisconfigured`: "persona … is signed in to app … — its own, kit.api.signedIn was given no app — and …
is served by app …: sign in there, kit.api.signedIn('…', { app: '…' })"); a client given `{ app }` sends it, the test's
own choice. Its calls carry the app's own token through a session
guard under every guard alias, which takes `auth-token-refresh` updates and drops the session on a refused token, as a
browser does. `profileId` is the token's (the sign-in service's pairwise subject — a row the client owns holds it),
`organization` the slug the token names at sign-in, `organizationKey` the probe's key for the persona's probe
organization (the test stack's sign-in service holds its organizations under those keys). What reads a person's
session at the sign-in service — organizations (list, all, create), members, grants, invitations, rename, owner —
refuses the probe and answers this client; an organization resolved by its slug (`organizations.entity`) answers the probe.

**Acting in another organization.** A session acts in the organization it signed in to. `await client.actIn(entitySlug)`
moves it into another organization of the person — one the test has just created — through the app's OWN switch
(`POST /authenticate/oidc/organization`, `testSessionHelper.move`), the endpoint the header's organization switch calls
in a browser: the app re-signs the session and the session takes that token. It answers the client that names the
organization (`organization`; `organizationKey` is null — the sign-in service keeps a created organization under a key
of its own, so its rows are read through the api); the session is ONE, so every client of that sign-in acts there from
then on. The slug is the one a call answered (`entitySlug` of the app's create or list), never written by hand. A
refusal is `TestKitMisconfigured` naming the organization and the app's code (`auth:organization`: the person belongs to
none of that slug), never the token, and leaves the session where it was. A criterion that has a person "sign in to act
in" or "switch to" an organization is written with it.
- Safety: it follows only addresses on the origin of the identity's `issuer`, so a stack whose sign-in is not its own
  mock is never driven; it reads no `OIDC_SECRET`, and no message holds a code, a token or a cookie (each value seen
  is blanked out of the message; no `cause` is attached).
- `TestKitUnavailable` (plain reason) — no identities file (`VIABLE_TEST_IDENTITIES` unset: a production-mode slot,
  a local run), an identity naming no `issuer`, or an app whose sign-in leads to another origin. A test author blocks
  such a criterion as `capability`, quoting it, and never leaves a failing or skipped test for it.
- `TestKitMisconfigured` — a guest persona, a persona with no identity, or a step that failed (the step, its status
  and the refusal's typed code).
- Sign in after the test's reset, once per test: before every test the stack puts its sign-in service's personas,
  organizations, memberships and grants back as it came up.
- At e2e level it is the SETUP of a browser test: `kit.api.signedIn(persona)` (the same persona the page signs in as)
  makes the records the page is then about — the person's own, in their organization — before the page opens.
- `kit.api.declaration(alias, app?)` — the backend declaration registered under an alias for an app (null when none):
  how a kit part finds a seed's protocol among the trees `use` was given.

## iam — people and access through the seed

`kit.iam.through(owner, iam?)` → `{ members(), memberOf(persona), grant(persona, permission, resources?),
revoke(persona, permission, resources?), add(persona, { owner? }), organization(title) }` over the organization
`owner` acts in (its session's, else the one `api.iam.mine` marks acting). `owner` is a `TestSignedInClient`
(`kit.api.signedIn('owner')`) — a probe client is refused (`TestKitMisconfigured`): the seed asks the sign-in service
with the person's own token. `iam` is the seed's tree (`appProtocols.api.iam`); absent, each member is found by its
alias (`TEST_IAM_SEED_ALIASES`: `api:iam:{mine,members,invite,grant,revoke,create}`) among the owner app's trees.
- Calls ONLY the seed's own `api.iam.*` handlers; the seed's DTOs are declared by shape in the kit (`TestIamMember`,
  `TestIamGrant`, `TestIamOrganization`, `TestIamOrganizationList`). A persona is found among the members by its
  identity's `email` (any case) — only the stack's own personas are reached, never an invented account.
- `grant`/`revoke` refuse a platform name (`viable--*`, `PLATFORM_PERMISSION_PREFIX`), an area marker
  (`project--admin`, `project--operator` — `TEST_IAM_AREA_MARKERS`: the platform gives them, the sign-in service
  answers `runtime:not-grantable` for either; the refusal's message names the project's own personas without a marker,
  as `personas.json` declares them, never one it does not have) and a persona
  that is not a member (`add` it first); the app's own refusal (a member who is no owner) is thrown as the call's error.
- Where nobody of the product works in organizations (`api.iam.mine` answers no `tenanted`), or the persona's area has
  none where others have, rights are the platform's owner console's to give and the application's own handler is refused
  (`iam:organization:untenanted`). `grant` and `revoke` read this and ask the stack's sign-in service itself, on the
  loopback (`VIABLE_TEST_IAM_ACCESS`, set beside the reset): the same call in a test, for the product's owner only, a
  permission the project does not declare refused. The app gets no endpoint for it. `add` and `organization` stay the
  application's.
- `organization(title)` → `TestKitUnavailable` where `api.iam.mine` answers `tenanted` other than `true` (absent reads
  false, as the seed's contract says); every member → `TestKitUnavailable` where the run hands out no identities.
- A grant reaches the grantee's claims once they sign in after it; the stack's per-test reset takes it away.
- A grant the persona source names (`permissions.<area>`) is where every test starts: the persona holds it for every
  record of its organization. A person a criterion has without it gets `revoke('<persona>', '<name>')` as the test's
  first step — a bare revoke takes EVERY grant of the name, a record's own included, so it comes before the
  application or the test gives one — and signs in after it; the same reset gives the grant back.

`kit.iam.keep()` leaves the stack's sign-in service as it is before the tests of this process: people, organizations and
grants made while somebody works in the running application stay. It is for a script that prepares data beside such work,
called at the top of the file (the mark, `TEST_IAM_KEEP` on `globalThis`, is read before each test) — never for a test,
which would begin from what others left:

```ts
import { kit } from '../kit/index.js'

kit.iam.keep()
```

## Security of the test helpers

- No new endpoint in the app: the kit reaches the app's data only through the app's own routes, and its people only
  app-scoped through the stack's IAM mock (the seed's handlers ask it as the signed-in person; an owner-console right
  is asked of the mock's own loopback control, which exists beside a test stack alone).
- `TestKitUnavailable` where no mock exists — a production-mode slot, the local executor: no identities file.
- Never a `viable--*` name: `personaHelper.read` drops them from the persona source, `kit.iam` refuses to grant one.
- No secret, token or cookie in a message, log or artifact: sign-in steps blank every value they saw; a navigation
  trail keeps origin and path only, long opaque path segments masked (`:id`).
- Grants made through `kit.iam` are undone by the stack's existing per-test IAM reset — verified in the publisher:
  `test-stack.ts` gives every job on a stack `VIABLE_TEST_IAM_RESET` (the mock's loopback reset URL),
  `helpers/job-runner.ts` wraps the kit preload with a `beforeEach` that POSTs it (`CHECK_JOB_STACK_PRELOAD`), and
  `test-stack/iam.ts` answers with `mock.restore(baseline)` — personas, organizations, memberships and grants as the
  stack came up (provider sessions stay). It runs BEFORE each test, so the last test's grants live until the stack
  stops; a reset that fails is tried once more and then fails the test as `TestKitMisconfigured` (the environment's
  failure, never the app's); the kit's own preloads never call it. A process that called `kit.iam.keep()` is left out.
- `kit.data` writes only into a schema that starts with `test_`; `kit.valkey` runs only commands on keys they name, each
  under the stack's own prefix: neither reaches a slot's own data or another stack's.

## data

`kit.data.reset()` empties every table of the scratch schema (identities restarted; the migrations
table `_owlmeans_migrations`, the auth tables `TEST_AUTH_TABLES` — `owl_auth_session`, `owl_auth_cache`:
the running api's sign-in state, so a signed-in page keeps its session across a reset — and `keep` left
alone) and runs the seed hooks; it refuses a schema that does not start with `test_`. Its truncate takes every table
at once under a running stack, so the server may end it for a deadlock with a request or a job still at work
(`TEST_DEADLOCK_CODE` `40P01`): it is run again, up to `TEST_RESET_RETRIES` times, `TEST_RESET_RETRY_MS` × the run's
number apart — any other error, and a deadlock past the last run, is thrown. The database is `DATABASE_URL` (or `opts.url`), the schema
`VIABLE_TEST_DB_SCHEMA` (or `opts.schema`). `seed(hook)` adds a hook (`tests/kit/seed.ts`), handed the
schema and a `query` inside it; `tables()`, `query(sql, params)`, `close()`.

`insert(table, row | rows)` writes rows straight into a table and answers the stored rows, ids and defaults included —
the start no screen or call makes: an earlier day, a given state, what another area or a job would have left.
`columns(table)` → `{ name, type, nullable, default }[]`: read it first, the names are the table's own.

```ts
const columns = await kit.data.columns('visit')
const [open, closed] = await kit.data.insert('visit', [
  { title: 'Open today', state: 'open' },
  { title: 'Closed two weeks ago', state: 'closed', created_at: new Date(Date.now() - 14 * 86_400_000), details: { size: 2 } },
])
```

A column left out (or `undefined`) takes its default. Dates go in as they are, a list into a list column as a list; into a
`json`/`jsonb` column an object, a list, a number or a flag goes as JSON, and text that already is JSON as it stands.
Several rows go in together or not at all. An unknown table or column throws `TestKitMisconfigured` naming the ones there
are; what the database itself refuses (a missing value, a foreign key) is thrown as it says it.

`upgrade({ migrations, before })` shows what a change does to data stored BEFORE it. A schema made anew has every migration
behind it and refuses the old rows, so nothing else in a test can show that: `migrations` (the names the source registers
them under) are taken out of the ledger, `before({ query })` puts the tables back to what they were and writes the old rows
— in one transaction —, then the application's own server is started once over the schema, as a release starts it, and
ended. The running stack stays up and serves what came of it.

```ts
await kit.data.upgrade({
  migrations: ['0002-visit-states'],
  before: async ({ query }) => {
    await query('ALTER TABLE visit DROP CONSTRAINT visit_state_enum')
    await query("INSERT INTO visit (id, title, state) VALUES ($1, 'Kept', 'pending')", [id])
  },
})
```

A name never applied throws `TestKitMisconfigured` naming those that were; a server that does not start over those rows
throws `TestUpgradeFailed` with its own reason: the application's fault. It takes a start's time, some seconds; needs the
api's build (`sources/api/dist`), which a stack leaves.

## jobs

`kit.jobs.use(queues)` gives the project's queue registry (its backend package's `queues`; a queue
already given by name is kept; `makeTestKit({ jobs: { queues } })` too). `kit.jobs.run(job, request?,
opts?)` enqueues the job — its `job:…` alias or its protocol — with `{ body?, params?, query?,
headers? }` as the queued entrypoint's envelope, on the queue that declares it (`opts.queue` to name
one), at `VALKEY_URL` under `VALKEY_PREFIX` (the stack's: the stack's worker consumes there), and waits
until it ends (`opts.timeoutMs`, default `TEST_JOB_TIMEOUT_MS`, 30 s) →
`{ id, queue, name, state: 'completed' | 'failed', value?, outcome?, error? }`. A failed job is a
result, never a throw; no broker, no prefix or no queue declaring the job throws `TestKitMisconfigured`
(naming the declared jobs); a job that did not end in time throws `TestJobTimeout`. The kit is a
producer only — it never consumes; the broker packages load on the first `run`; `close()` releases the
connections (the kit's own `close` does).

`kit.jobs.settled({ queues?, quietMs = 300, timeoutMs? })` → `{ completed, failed }` waits for work a test does not
name (a producer's job): it polls the broker's counts of the watched queues (every queue given when
`queues` is absent) on the same producer connection, one queue after another, until none is waiting, active or delayed
for `quietMs`. A schedule's own runs are left out of the wait and of the counts: its next run always stands in the
queue, delayed. The counts are this test's: the jobs enqueued since `kit.reset()` (`kit.jobs.fresh()` marks the start by
hand; without either, every job the run's stack kept). A queue that removes finished jobs keeps none. Refusals as `run`'s
(`TestKitMisconfigured` naming the declared queues; `TestJobTimeout` naming how many jobs were still busy).

## valkey

The key-value store the stack's own processes use (`VALKEY_URL`), read and written directly: `get(key)`, `set(key, value,
{ seconds? })` (text as it is, anything else as JSON), `del(...keys)`, `keys(pattern?)`, and `command(name, ...args)` for
every other command on data (`hset`, `lpush`, `zadd`, `xadd`, `expire`, `incr`, …), its arguments as the server takes them.
A key is named WITHOUT the stack's prefix: it is put on every key (`prefix()` tells it) and taken off what `keys` answers.
A record of the application's own store resource is JSON under `<resource>:<id>`:

```ts
await kit.valkey.set('visit_draft:42', { id: '42', title: 'Left half written' }, { seconds: 600 })
await kit.valkey.command('hset', 'visit_counters', 'today', 7)
```

`command` runs only what works on keys it names (`TEST_VALKEY_COMMANDS`); the server's own commands, a flush, another
database, scripts and patterns throw `TestKitMisconfigured`, so no test reaches another prefix or empties the server. Jobs
go through `kit.jobs`, never through their queue's keys. The connection opens on the first use and `kit.close()` ends it;
a store that does not answer in 10 s is `TestKitUnavailable`. `kit.reset()` does not touch the store: a test removes the
keys it wrote, or names them as its own.

## planning — the stock planning tree

`kit.planning.through(client, tree)` (`tree` = `appProtocols.api.planning`, a `makePlanningProtocols({ definitions:
true })` tree) → thin calls, no client-planning store or feed; `@owlmeans/planning` loads on the first call:
- `container(title, { type?, fields? })` — a project-kind card (the ONE project type of the schemas when no type).
- `stages(container, labels, { type })` — a VALID flow `<type>-stages` at the container's layer: one status per label
  (kebab keys, a repeat gets `-2`), the first `initial` and planned, the last `terminal` and closed, the ones between
  in progress, one explicit move `to-<key>` into each from every other; the type declared again there (from
  `schema.list`) with that flow alone; `schema.define { project, flows, types }` as the caller (the owner). ≥ 2 labels.
- `card(container, { type, title, status?, fields? })` — `status` (a key or a label) puts it straight into that stage.
- `move(card, status)` — by the transition of its primary flow at its container's layer that leads there from where it
  is now (read again), an explicit one first; a miss throws `TestKitMisconfigured` naming where it can move and every
  status of the flow. `cards(container)` — the cards directly under it, every page.
- Every write is `execute` with `wait: true`: it answers the committed card.

## upload — the stock upload tree

`kit.upload.through(client, uploads).send(paths | UploadInput[], { open? })` → `{ session, files, refs }` through
`@owlmeans/client-upload` (`makeUploadClient`, `/node` `fromPaths` for paths — a folder sends every regular file
under it, symlinks skipped): open, every file with no client precheck (the server decides — a refusal is a rejected
row of `files`, never a throw), seal. `refs` = `{ session, file }` per accepted file — what the app's record keeps.
A tree not given to `kit.api.use` → `TestKitMisconfigured`; a failure the server answered → thrown naming the file.

## documents — files with a known text, made in the process

No fixture on disk, no writer to install: a test asks for a file and asserts its `text`.

- `kit.documents.sample(format)` — `md`, `txt`, `html`, `docx`, `pdf` with one title and text (letters past Western
  European ones in it), and `doc`, a genuine Word 97–2003 file whose `text` is one of its paragraphs.
- `kit.documents.make({ format, text, title?, name? })` — any of them; `text` is paragraphs split by a blank
  line. The pdf wraps long lines (compare words, not line breaks), maps every character back to Unicode, and refuses
  a text of over 250 distinct characters (`TestKitMisconfigured`). The `doc` is a binary Word file with the text and
  no styles: made for an application's reader, not to be opened in Word.
- Both answer `{ format, name, mime, bytes, text, title?, upload, payload }`: `upload` goes to
  `kit.upload.through(client, uploads).send([document.upload])`, `payload` to
  `page.locator('input[type="file"]').setInputFiles(document.payload)`.
- `await kit.documents.serve(document)` → its address on the loopback until `kit.close()`. An application of the test
  stack reads it: its document helper admits a loopback address under `VIABLE_TEST_STACK=1` and refuses it elsewhere.

`tests/documents.spec.ts` reads every one back with `@owlmeans/document-text`, the reader a target uses. The `doc`
sample's licence is the package's `THIRD-PARTY-NOTICES.txt`.

## media — sound, video and picture files

`kit.media.sample(format)` — `mp3`, `wav` (a two-second tone), `mp4`, `webm` (two seconds of a moving test picture with
sound), `png`, `jpg` (the picture, 96×72): `{ format, name, mime, bytes, seconds?, width?, height?, sound, title?, upload,
payload }`, the last two as a document's. The files ship inside the kit (`src/media/samples.local.ts`, made with ffmpeg
from its own test sources): the test tools carry nothing that writes sound or video. The `mp4` holds MPEG-4 Part 2, which
a server reads and a browser does not play — a test that plays a video takes `webm`.

## upload folder — what an agent-driven browser's file dialog offers

`makeTestUploadFolder(dir)` → `{ dir, fill, make, prepared }`, for the HOST of a browser session, never for a test:

- `fill(own?)` writes the samples (`document.<format>`, `sample.<format>`, `photo.png`, `notes.txt`), then the regular
  files of `own` (the project's `tests/fixtures/files`) over them; a symbolic link is not followed.
- `make([{ name, text, title? }])` writes real documents, the format read off the extension; a path, an unknown extension
  or an empty text throws `TestKitMisconfigured`, and a link standing under the name is replaced, not written through.
- `prepared(args)` turns the arguments of a session's `upload` action: its `make` documents are written and named in `files`.

The preview pod's browser driver and the viable library's test host both open their sessions over this one folder: a
sample promised by one and missing in the other left every upload criterion unreachable in real projects while the
host's own runs passed. A folder of either's own is the thing not to write again. `tests/upload-folder.spec.ts`.


## Personas

`personaHelper.derive(source?)` derives the project's personas from its app map (`apps`), else its
structure, else the legacy map, with `tenancy`, area `audiences` and extra `permissions`. Order: the
owner (`owner`); one per area that needs a sign-in, served by its home app (one per audience where
the area has audiences); `other-org-member` (in `probe-other`) when an area is tenanted; the SECOND person of every
persona of an area of kind `user` — `<key>-2`, `peerOf` the first one's key; the guest
(`guest`, `signedIn: false`). The second person has the first one's area, app, permissions and organization and an
identity of its own (key, label, e-mail, name, profile): a rule between two ordinary people — one's records out of the
other's sight, a claim refused to the other — is tested with those two, `user` and `user-2`. `owner` and the people of
areas of kind `admin` and `operator` are staff, never "another ordinary person", and get no second person. In the stack's sign-in service every organization has an owner: `owner` owns `probe`,
and `other-org-member`, alone in `probe-other`, owns that one (`iamMockSetupHelper.personasOf`) — signed in, it gives
grants there and makes what only an owner may. `owner` is also the application's administrator (it holds
`project--admin`); `other-org-member` holds no marker — the persona of "an organization's owner without administration
access", never `owner` with the marker taken away. Guest areas and the static site part get none of their own. A
`TestPersona` carries `key`, `label` (the IAM picker's button name), `app`, `area`, `kind`,
`organization` and its `organizationKey`, `tenanted`, `permissions` (the area's marker plus extras), `peerOf`,
`signedIn` and `path`; it
is the platform IAM mock's persona source (`IamMockPersonaSource`) as it is.

`personaHelper.read(dir = 'tests/kit', env = process.env)` → the tree's `PersonaSource`: `<dir>/personas.json`
(relative to the cwd — the tree's root in a run) parsed as `parse` reads it, every `viable--*` name dropped, and — when
the file names no tenancy — `IAM_TENANCY`'s (`users`, `operators`). No file → `{}` plus that tenancy; an unreadable
or malformed file → `TestKitMisconfigured`. The template's `tests/kit/personas.ts` reads exactly this. The publisher
derives the stack mock's personas and probe identities from `read(<tree>/tests/kit, {})` alone, and runs the stack's
servers with that tenancy: the people the file declares are exactly the ones that sign in, a browser persona holds its
`personas.json` grants and an audience persona gets an identity. Only a tree without the file (or with an unreadable
one) derives from the slot's own app map and tenancy.

## browser

`kit.browser.open({ app?, viewport?, locale?, timezoneId?, consent? })` → a session on a fresh context with
fixed pages (`BROWSER_SESSION_DEFAULTS` of `@owlmeans/test-ui`: 1280×800, `en-US`, `UTC`, light,
reduced motion), console and network captured by test-ui's `makeBrowserCapture` — the tabs the page
opens too, URLs without query or fragment, no `data:` requests, 500 console and 1000 network lines,
each text cut by viable-common's `reportBoundHelper.message` (the capture's `cut`, ending
`TEST_TRUNCATION_MARK` like every report); `goto(path, { consent? })` resolves against the app's web. Playwright's
types come through test-ui's re-exports (`Page`, `BrowserContext`, `Locator`, `Route`), so the kit and
test-ui always name one Playwright.

**Cookie consent.** The kit decides the consent of every page it leads, through test-ui's settle-aware
`acceptConsent`: it waits until the app's consent store settles — its `[data-consent-dialog]` shown, then
"Accept all" pressed and the dialog gone; or a decision marked on `<html data-consent="decided|idle">`, which
returns at once — and leaves a page that never settles as it is.
- `goto` — an HTML answer only (a JSON or file answer is never waited on), within `TEST_CONSENT_TIMEOUT_MS` (10 s).
- `signIn` — on the start page (the app refuses a sign-in until consent is given) and again on the page it lands
  on (another app's path, a cold first paint), each within the sign-in timeout; then the marketing-consent step.
- `signedOutGate` — after the sign-in screen came, within `TEST_CONSENT_TIMEOUT_MS`.
- Opt-out (`TestConsentMode` `'ignore'`): `open({ consent: 'ignore' })` or `kit.browser.test(…, { consent: 'ignore' })`
  for every page of the session (its `goto`, `signIn` and `signedOutGate`), `goto(path, { consent: 'ignore' })` for
  one page. Such a test decides the consent itself — before a sign-in — and nothing else answers it.

- `signIn(page, persona, { path?, from?, method?, timeoutMs? })` signs in through the test IAM, starting at
  `path`, else at the path `signedOutGate` last opened on that page (the gate the test just met — and
  where the person lands after), else the persona's area — in the persona's OWN app (the owner's is the admin app,
  whichever app the session was opened for) —, else `/`: the identity's
  cookie when it has one, its `login_hint` added only to authorization requests sent to its issuer,
  else its button in the persona picker; the cookie consent answered at the start and where it lands (above),
  the marketing-consent step after it; done when `[data-require-auth]` is gone. A guest is left signed out; a persona with no identity
  throws `TestKitMisconfigured`.
- **From the header.** `signIn(session, persona, { from: 'header' })` is the person's own press on a page that shows
  itself signed out: it clicks the open page's header "Sign in" (`HEADER_SIGN_IN_SELECTOR`, `a[data-header-action]` —
  the template's `HeaderActions`; "Log out" is a button), so the sign-in runs in THAT page's app and lands where the
  app returns — its home page; no place is awaited, the test asserts it. `TestKitMisconfigured` when the page shows no
  such control within `TEST_HEADER_SIGN_IN_TIMEOUT_MS` (a blank page, a file answer) or a `path` is given beside it.
- **The return.** A sign-in given a `path`, or started from a `signedOutGate`, must come back there: once the page is
  back on the app (past the dispatcher) it has `TEST_RETURN_GRACE_MS` (5 s) to reach that pathname, else
  `TestKitReturnLost(expected, landed, trail)` is thrown at once — never a 30 s locator timeout on the page the test
  expected. The app's post-sign-in step comes BEFORE the place: a person with a consent still to give is shown the
  marketing-consent step at its own address (`/consent/marketing`) and returned only once it is answered, so the kit
  answers it first — whichever shows within the grace, the place or the step — and gives the place the same grace
  again after it. An app that shows neither, or goes elsewhere after the step, lost the place. Rule: pathnames only, ONE trailing slash ignored, otherwise strict equality (case kept; query and fragment
  never compared). `trail` is every main-frame address the sign-in passed (origin + path, at most
  `TEST_NAVIGATION_LIMIT`); `kit.browser.test` saves it as `navigation.json` (kind `log`) beside the other artifacts.
  A sign-in from the persona's own area (no path, no gate) is not checked.
- `testIdentitiesHelper.read(path)` reads `VIABLE_TEST_IDENTITIES`: a list or `{ identities }`; `key`
  is read as `persona`, `login_hint` as `loginHint`, and an older file's `cookies` list as the cookie
  on the issuer's host. The entry shape is viable-common's `TestIdentity`.
- `signedOutGate(page, path)` → `{ loading, signIn }`: whether the gate's loading state painted, then
  the sign-in screen came. The path is remembered for the page: a following `signIn` without a `path`
  signs in from it. The gate stands at the address of a signed-in area only: a page of the guest area —
  the app's own address — shows itself to a signed-out visitor (`signIn` is `false` there). Open such a
  page with `session.goto(path)`; the sign-in that starts from its header's "Sign in" is `{ from: 'header' }` (above).
- `dialogs(page)` → the one record dialog: `wait({ name? })` after its entry animation, `close()`,
  `clickOutside()`.
- `kit.browser.test(name, body, { app?, persona?, consent?, timeoutMs?, file? })` — a `bun test` case over a
  fresh page (120 s default; `consent` as `open`'s); on failure its screenshot, accessibility tree, console and network are saved
  and recorded, then the failure is rethrown. The evidence covers EVERY session the test has open, the ones its
  body opened with `open()` included: one tree per open page in `aria.yaml`, the newest session first (they share
  the bound), the newest page's screenshot, the console and network of all in time order; every one of them is
  closed with the test. `capture(session, name)` records one session on demand. In `network.json` a refused call (an
  `xhr` or `fetch`, 4xx or 5xx) carries `answer`: why the application refused it, in one line — an OwlMeans error's
  message without its stack, else the body's head (`TEST_ANSWER_CHARS`, 300).
- A session the test closes itself (a helper's, in a `finally`) leaves its page's tree as it last was, headed as closed; a page the
  app drew nothing on is written as `# blank: …`, never left out; a page nobody opened has none.
- The accessibility tree (`aria.yaml`, kind `aria`) is the topmost open dialog's when one is visible, else the
  page's `body` — Playwright's `ariaSnapshot`, headed `# the open dialog|the page at <origin+path>` (no query),
  cut at a line past `TEST_ARIA_CHARS` (20 000); a page that gives no tree within `TEST_ARIA_TIMEOUT_MS` leaves none.
  It is what a reader without the screenshot locates against: each control's role and name.
- The sign-in selectors (`LOGIN_METHOD_SELECTOR`, `LOGIN_TERMS_SELECTOR`, `REQUIRE_AUTH_SELECTOR`,
  `MARKETING_CONSENT_SELECTOR`) are viable-common's `TEST_*_SELECTOR` constants, shared with
  viable-browser-session's dispatcher sign-in.

The artifacts sidecar is `artifacts.json` in `VIABLE_TEST_ARTIFACTS`:
`{ version: 1, artifacts: [{ name, file?, kind, path }] }` (`TestArtifactsSidecar`, kinds
`screenshot`, `trace`, `console`, `network`, `log`, `aria`) — the executor joins each entry to its case by name.

## bot and criteria

`kit.bot.through(client, protocols)` drives one app's bot surface on the mock transport: `connect`,
`simulate(connection, input)`, `activity`, `waitForActivity(match, { timeoutMs?, intervalMs? })`.
`kit.bot.mock(plugins)` is `server-bot`'s mock transport for a handler driven in process.
A connection whose token holds the word `refused` (Slack's `botToken` or `userToken`, WhatsApp's `accessToken`, the others'
`token`) is refused by every platform's mock as the service refuses it (`bot:credentials-rejected`): connect with
`refused-token`, in the kit or in the screen's own field, to prove a failed verification.

`kit.criteria.name(title, card, criteria)` → `<title> [AC:<card>/<criterion>]…`, the one link from a
test case to the acceptance criteria it proves; `tagged(title, refs)` takes `<card>/<criterion>` refs;
`refsOf(name)` reads them back. A tag the wire cannot carry, or no criterion, throws a `TypeError`.

## Rules

- Nothing here imports `@owlmeans/test-iam` or `@owlmeans/viable-browser-session` — not even a spec:
  a public package never depends on a private one.

- Tests import the kit from `tests/kit/index.ts`, never build a second kit per file, and never `kit.api.use`
  a tree the index already registers; `{ app }` goes only on a client meant for that one app's api.
- Script every model call a test causes; an unscripted call fails the test, never retries into a pass.
- A browser test leaves the cookie consent to the kit: it never dismisses the dialog, nor widens a locator with
  `.or()` around it; a test about the consent itself opts out (`consent: 'ignore'`) and decides it.
- Reset the scratch schema in the test that needs a clean slate; never point `VIABLE_TEST_DB_SCHEMA`
  at a schema outside `test_*`. A signed-in session (`kit.api.signedIn`, a browser's) opens after the reset.
- What a test starts from may be written directly (`kit.data.insert`, `kit.valkey`, a job); what its criterion says the
  application does is done by the application, and what is asserted is what the application answers or shows.
- Name every test that proves a criterion with `kit.criteria.name`; an untagged test proves no criterion to
  the report. It still fails its run: a flow's API test with no criterion to tag is that flow's alarm.
