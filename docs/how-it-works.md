# How it decides

The decision is a pure function in `src/core/decide.ts`. It gets the pull requests of a repository as they are now, and gives back one decision. It reads nothing and changes nothing.

## Who is in the queue

A pull request is in the queue when it has the queue label and does not have the failed label. A pull request that failed leaves the queue until someone removes the failed label.

## Whose turn it is

The queue is sorted by these rules, and only the first pull request is worked on. The rest wait.

1. The priority. The priority labels are listed from the most to the least urgent. A pull request with several keeps the most urgent one.
2. The age. The oldest pull request goes first.
3. The number, when everything else is the same.

A pull request with no priority label counts as `normal`, which is the label in the middle of the list (the position of the list length divided by two, rounded down).

## The CI of the others

Only the pull request whose turn it is has the active label, and the CI of the repository is set to run only for pull requests that have it. The others do not use the CI while they wait.

- Tsugi adds the active label to the first pull request. The CI starts from the label.
- It takes the label away from every other pull request, and from one that fails.
- A check that is required and was skipped does not count as passed. Tsugi waits for it to run.
- The repository needs a workflow that reacts to the active label. The CI of Mirror is an example.

## What happens to the first one

The checks are made in this order, and the first that applies decides.

| Order | Situation                                       | Decision                         |
| ----- | ----------------------------------------------- | -------------------------------- |
| 1     | It is a draft                                   | `fail` with `draft`              |
| 2     | It has conflicts with the base branch           | `fail` with `conflicts`          |
| 3     | It has no active label yet                      | `activate`                       |
| 4     | The base branch has moved on and it is behind   | `update`                         |
| 5     | The required checks passed                      | `merge`, with the commit sha     |
| 6     | The required checks failed                      | `fail` with `checks_failed`      |
| 7     | The head changed longer ago than the CI timeout | `fail` with `timeout`            |
| 8     | The checks are running                          | `wait` with `checks_running`     |
| 9     | The checks have not started                     | `wait` with `checks_not_started` |

When there is nobody in the queue the decision is `idle`.

- An update comes before a merge even if the checks passed, because they were for the old base branch. After the update there is a new head commit and its checks start again.
- The merge carries the sha of the commit that was tested, so a merge can be refused if the head changed after.
- The CI timeout counts from the last thing that happened to the pull request, which is the later of its last commit and its last change, such as a label. A commit that is old when the pull request joins the queue does not run out of time.
- A check that was skipped never takes away a result that already passed or failed for the same commit. A new run that is going does.
- It only looks at the pull requests to `TSUGI_BASE_BRANCH`. A pull request on top of another one is left alone.
- It looks again sooner, every `TSUGI_ACTIVE_POLL_SECONDS`, while a pull request is waiting for its checks or it has just done something, so a merge does not wait for the next normal pass.
