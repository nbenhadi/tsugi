# Configuration

Tsugi reads these variables from the environment. When a `.env` file is in the folder where it runs, it is read too, and a variable already in the environment wins over the file. A variable that is empty or missing uses its default.

## Required

| Variable       | Description                                                                                  |
| -------------- | -------------------------------------------------------------------------------------------- |
| `GITHUB_TOKEN` | A fine-grained personal access token for the repositories                                    |
| `TSUGI_REPOS`  | The repositories to watch, as `owner/name`, separated by commas. Each one is taken only once |

The token needs these permissions on those repositories. The results of the CI are read from the runs of GitHub Actions, because a fine-grained personal access token cannot read check runs.

| Permission    | Access     |
| ------------- | ---------- |
| Contents      | Read/write |
| Pull requests | Read/write |
| Issues        | Read/write |
| Actions       | Read       |
| Metadata      | Read       |

## Optional

| Variable                    | Default                                                          | Description                                                                                                         |
| --------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `TSUGI_BASE_BRANCH`         | `dev`                                                            | The branch the pull requests are merged into                                                                        |
| `TSUGI_QUEUE_LABEL`         | `queue`                                                          | The label that puts a pull request in the queue                                                                     |
| `TSUGI_FAILED_LABEL`        | `queue: failed`                                                  | The label a pull request gets when it fails. It cannot be the queue label                                           |
| `TSUGI_ACTIVE_LABEL`        | `queue: active`                                                  | The label of the pull request whose turn it is. Its CI starts with it. It cannot be the queue or the failed label   |
| `TSUGI_PRIORITY_LABELS`     | `priority: urgent,priority: high,priority: normal,priority: low` | From the most to the least urgent. A label cannot be repeated                                                       |
| `TSUGI_MERGE_METHOD`        | `squash`                                                         | `squash`, `merge` or `rebase`                                                                                       |
| `TSUGI_REQUIRED_CHECKS`     | `ci`                                                             | The checks that must pass before a merge, separated by commas                                                       |
| `TSUGI_POLL_SECONDS`        | `60`                                                             | How often GitHub is asked for news. At least 5                                                                      |
| `TSUGI_ACTIVE_POLL_SECONDS` | `15`                                                             | How often GitHub is asked for news while a pull request is going. At least 5. It is never longer than the poll time |
| `TSUGI_CI_TIMEOUT_MINUTES`  | `30`                                                             | How long to wait for the checks of a pull request, counted from the last thing that happened to it. At least 1      |
| `TSUGI_DRY_RUN`             | `false`                                                          | `true`, `1` or `yes` for on. `false`, `0` or `no` for off                                                           |
| `TSUGI_LOG_LEVEL`           | `info`                                                           | `debug`, `info`, `warn` or `error`                                                                                  |
| `TSUGI_WEB_PORT`            | off                                                              | The port of the web page. Without it no port is opened                                                              |
| `TSUGI_WEB_PASSWORD`        | none                                                             | A password for the web page. Any user name works                                                                    |
| `GITHUB_API_URL`            | `https://api.github.com`                                         | Only for GitHub Enterprise. It must be a full address                                                               |

## Checking it

```bash
node dist/bin.js check
```

It lists every problem at once, with the name of the variable. It never prints the token, only its last four characters.
