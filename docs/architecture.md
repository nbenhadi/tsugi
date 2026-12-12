# Architecture

Tsugi is a small service. The decision about what to do is a pure function, and everything that talks to the outside is kept apart from it.

## Layers

```text
src/
  core/      the decision logic, with no network and no disk
  github/    the adapter that talks to the API of GitHub
  config/    reads and checks the environment
  runner/    one pass of read, decide and act, and the loop around it
  cli.ts     the commands
  bin.ts     the entry point of the process
```

- `core` imports nothing from the other layers.
- `github` and `runner` depend on `core`, never the other way round.
- `config` is read once at the start and passed down. No other file reads `process.env`.

## State

Tsugi keeps no state of its own. What it needs to know is on GitHub: the labels, the head of each pull request and the result of its checks. It can be stopped and started at any time.

## Files

One responsibility per file, in kebab-case. A test sits next to the file it tests, as `name.test.ts`. There are no barrel files.
