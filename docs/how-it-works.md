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

## What happens to the first one

The checks are made in this order, and the first that applies decides.

| Order | Situation                                       | Decision                         |
| ----- | ----------------------------------------------- | -------------------------------- |
| 1     | It is a draft                                   | `fail` with `draft`              |
| 2     | It has conflicts with the base branch           | `fail` with `conflicts`          |
| 3     | The base branch has moved on and it is behind   | `update`                         |
| 4     | The required checks passed                      | `merge`, with the commit sha     |
| 5     | The required checks failed                      | `fail` with `checks_failed`      |
| 6     | The head changed longer ago than the CI timeout | `fail` with `timeout`            |
| 7     | The checks are running                          | `wait` with `checks_running`     |
| 8     | The checks have not started                     | `wait` with `checks_not_started` |

When there is nobody in the queue the decision is `idle`.

- An update comes before a merge even if the checks passed, because they were for the old base branch. After the update there is a new head commit and its checks start again.
- The merge carries the sha of the commit that was tested, so a merge can be refused if the head changed after.
- The CI timeout counts from the last change of the head commit.
