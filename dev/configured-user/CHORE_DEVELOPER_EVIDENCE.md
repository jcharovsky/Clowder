# Chore Developer Evidence

## Status

Implemented and locally verified. This slice adds `Chore` as an independent root work type with the same setup and closure contracts as `Feature`. It does not change the deferred Jira tenant-identity check.

## Scope

- Jira accepts `Chore` with one native Stage Parent and one linked Epic grouping parent.
- Linear accepts `Chore` when `linear.type-labels.Chore` is explicitly configured. Existing three-label configurations remain readable.
- Linear Chores are top-level issues and may own Subfeatures and Bugs.
- Feature and Chore roots use the same Product Manager closure authority and delivery gates.
- Feature setup accepts `--work-type Feature|Chore` and records the root type in the manifest. A missing manifest field remains compatible as `Feature`.
- Schemas, templates, doctor checks, role guidance, and operational documentation describe the canonical type.

## Focused verification

| Check | Result | Evidence |
| --- | --- | --- |
| Linear adapter suite | Passed, 49 tests. | `node --test dev/tests/linear-adapter.test.mjs`. |
| Linear Chore root and decomposition | Passed. | `configured Chore is an independent root with the same native decomposition contract as a Feature`. |
| Jira mutation fixture | Passed. | `bash dev/tests/jira-entity-mutate.sh`, including Chore creation and Epic grouping. |
| Chore setup dry run | Passed. | `scripts/start-feature.sh --repo <fixture> --dry-run --work-type Chore FIX-1 db-migration`. |
| Syntax and diff checks | Passed. | `node --check scripts/linear-adapter.mjs`, `bash -n` on changed shell entrypoints, and `git diff --check`. |

The broader Linear integration file reached five passing tests but was interrupted after an existing long-running fixture process remained pending. No live provider or remote mutation was used.

## Decisions and residual risk

- `Chore` is opt-in on Linear through the type-label map, preserving existing configurations until the label is configured.
- Jira configuration now requires the canonical six-type list, including `Chore`.
- The independent P1 Jira REST versus ACLI tenant identity check remains assigned to the next slice.
