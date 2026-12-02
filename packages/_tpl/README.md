# `@owlmeans/<provider-package>`

> **Template.** `packages/_tpl` is the private starter of a connect package. Copy it to
> `packages/<provider-package>`, rename the package in `package.json`, replace every `<placeholder>`
> below and delete both template notes; remove `"private": true` when the package is ready to
> publish.

The `<Provider>` provider of [`@owlmeans/<contract-package>`](https://github.com/owlmeans/common/tree/main/packages/<contract-package>):
`<one line — what it adds to the contract's host>`.

## Installation

Install it together with the common contract package it plugs into:

```sh
bun add @owlmeans/<provider-package>@^<version> @owlmeans/<contract-package>@^<version>
```

## Registration

Registration is explicit — importing the package registers nothing. Register the provider once, in
the context factory, with the package's `appendXxx`:

```typescript
// in makeContext
appendXxx(context)                  // or appendXxx(context, options)
```

Application code keeps resolving the contract's provider-agnostic host and never names the provider.

## Configuration

What `appendXxx(ctx, options?)` takes and the configuration it reads — a plugin record such as
`'_external:<provider>'`, or a typed `cfg.<provider>` block:

| Option or record | Default | Purpose |
|---|---|---|
| `<option>` | `<default>` | `<what it changes>` |
| `<RECORD_ID>` (`'_external:<provider>'`) | — | `<what the record carries, where its secret is read from>` |

## API

- `appendXxx(ctx, options?)` — register the provider in the contract's host
- `makeXxx(options?)` — the provider, built without registering it
- `<PROVIDER_ID>`, `<RECORD_ID>` — the provider id and its config record ids
- `<ProviderOptions>` — the options and record types

## Related packages

- [`@owlmeans/<contract-package>`](https://github.com/owlmeans/common/tree/main/packages/<contract-package>)
  (common) — the provider-agnostic contract and host this package plugs into

## License

MIT — see the repository [LICENSE](https://github.com/owlmeans/connect/blob/main/LICENSE).

> **Template.** Write no `## Agent guidance` section: the release tooling generates it, between its
> own markers, after the last section when it syncs the package's agent skills.
