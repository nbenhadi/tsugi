# Claude Instructions

@docs/architecture.md

## Communication style

No em dashes. Use short sentences, periods, commas.
Responses in Spanish.

## Language

All code in English: variables, functions, types, constants, file names, comments, commits, pull requests and docs.

## Formatting

No alignment padding. `const x = 0` not `const x       = 0`.
No non-ASCII characters in code: no accents, no emojis, no special symbols.
Respect the existing ESLint and Prettier config. Never disable a rule without a cause.

## Comments

Write no comments by default.
Only comment when the WHY is non-obvious: a hidden constraint, a workaround, a subtle invariant.
Never explain what the code does. Well-named identifiers do that.
One line max. No block comments.

## Code quality

No duplicated logic. Extract before copy-pasting.
No dead code, no unused variables, no commented-out blocks.
Keep functions small and single-purpose.
No `any`. Use `unknown` and narrow the type.
No non-null assertions (`!`). Handle `undefined` explicitly.
No `as` casts unless narrowing from `unknown`.
`exactOptionalPropertyTypes` is on. Do not assign `undefined` to an optional property.
No enums. Use string unions.
Errors that can happen are returned as a result, not thrown.

## Architecture

`core` is pure: no network, no disk, no clock, no `process`.
The adapters implement the ports that the runner needs.
Only `config` reads the environment.
Tests first, and see them fail before writing the code.

## Performance

Tsugi runs for a long time on a slow and small machine. Keep it light.
Import from `zod/mini`, never from `zod`.
No heavy dependencies. Use the `fetch` of Node for GitHub, not Octokit.
Ask GitHub as little as possible: one request per repository when the queue is empty, conditional requests with `ETag`, and details only of the pull request whose turn it is.
Check the size of `dist/bin.js` when a dependency is added.

## Documentation

Write only what exists. No plans in the docs.
Blank line after every heading. Lists use `-`. Code blocks always have a language.
No non-ASCII characters. No inline HTML.

## Git

Branch names: `feat/`, `fix/`, `hotfix/`, `chore/`, `docs/`.
Commit messages: Conventional Commits, short, in English.
Never run git add, commit, push, merge, switch, checkout or rebase. The user does all git operations. Only provide commit messages when asked.
