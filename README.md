# Tsugi

A merge queue for GitHub. It merges pull requests one at a time.

The native merge queue of GitHub is not available for a private repository of a personal account. Tsugi does the same job with a label.

## Configure

Tsugi reads its settings from the environment, or from a `.env` file in the folder where it runs. Copy the example and fill in the token and the repositories.

```bash
cp .env.example .env
```

Every variable is explained in [docs/configuration.md](docs/configuration.md).

## Check

```bash
pnpm install
pnpm build
node dist/bin.js check
```

`check` reads the settings and says what is wrong, or what Tsugi will use. The token is never shown, only its last four characters.

```bash
node dist/bin.js once --dry-run
node dist/bin.js once
node dist/bin.js start
```

- `once` goes through the queue of each repository one time and exits. It exits with 1 if GitHub failed.
- `start` repeats it every `TSUGI_POLL_SECONDS` and stops cleanly on `SIGTERM`.
- `--dry-run` says what it would do and changes nothing. Try it first.

The logs go to the standard output. A read-only web page with the queues and the logs is described in [docs/web-page.md](docs/web-page.md). With Docker, follow them with `docker compose logs -f`.

## Development

```bash
pnpm test
pnpm lint
pnpm lint:types
```

The layers are in [docs/architecture.md](docs/architecture.md) and the rules of the queue in [docs/how-it-works.md](docs/how-it-works.md).

## License

MIT
