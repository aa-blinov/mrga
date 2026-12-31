# Contributing

Thanks for looking at MRGA.

## Before you open a pull request

- **Open an issue first** for anything larger than a fix. A design discussed in an issue costs less than discovering a mismatch after implementation.
- **One concern per pull request.** Keep fixes and refactors separate.
- **Match the existing code.** Read a file in full before changing it, and follow the repository conventions.

## House rules for the pull request

- `README.md` still describes what the project actually does. Update it in the same pull request when behavior changes.
- `CHANGELOG.md` has an entry for user-visible changes.
- New behavior comes with a Vitest test.
- No new dependency without a reason written down next to it.
- No emojis and no em dashes in any file.

## Running the checks

```bash
pnpm test
pnpm typecheck
pnpm build
```

The house-style check runs in CI on every push and pull request.

## Commit messages

```
<area>: <what changed, in the imperative>

<why it changed, and what it rules out>
```

## Code of conduct

By participating you agree to abide by the [Code of Conduct](CODE_OF_CONDUCT.md).
