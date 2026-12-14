# Configured assignment Tester evidence

## STATUS

Final deterministic verification passed at `4be69db` on `feat/linear-compatibility`, 2026-12-14T17:00:06Z. Previously reported blockers B1 (missing batch CLI consumer entrypoint) and B2 (`already-matched` skipping reread) are resolved and independently verified end to end for both Jira and Linear. Durable replay now ties `replayed` to a verified receipt for the exact `mutation-id` and `plan-digest` rather than to the target assignee alone. The full Chore root lifecycle (setup, gates, verified closure, child rejection, and legacy mapping preservation) passed for both providers. The complete deterministic validator `CLOWDER_LINEAR_LIVE=0 dev/scripts/validate.sh` passed with 0 failures. Live Jira and Linear tracker tests remain pending authorized disposable targets.

## SOURCES

- `dev/configured-user/PRD.md`, acceptance outcomes A2, A4, A5, A6, and A7.
- `dev/configured-user/TECHNICAL_DESIGN.md`, explicit preview and apply contract, provider adapter contract, receipt, reread, recovery, and Chore lifecycle sections.
- `dev/configured-user/TEST_PLAN.md`, cases A3, A5 through A10, and A12 through A14.
- `dev/configured-user/ADR-001-jira-assignee-eligibility.md`, approved read-only Jira eligibility boundary.
- `CONTEXT.md` and `JIRA_RULES.md`, provider hierarchy, ownership, mutation, and receipt rules.
- `dev/configured-user/CHORE_DEVELOPER_EVIDENCE.md`, used only as a scope and claimed-evidence reference, not as independent proof.
- Reviewed head `4e7b571`, including `scripts/assignment-batch.mjs`, `scripts/jira-assignee.mjs`, `scripts/linear-adapter.mjs`, and the existing mutation entrypoints.

## OUTPUTS

- This evidence file records the independent focal retest and two reproducible batch defects.
- No product code, fixture, configuration, tracker card, or remote state was changed.
- Git authorization for this worktree is local commit without push.

## ENVIRONMENT

| Field | Value |
| --- | --- |
| Worktree | `/Users/jcharovsky/Documents/Programacion/Proyectos/Clowder-stable-skills`. |
| Branch and head | `feat/linear-compatibility`, `4be69db5f2c3d660bbd99a07c230b7c64371c224`. |
| Runtime | Node `v26.7.0`, Bash `3.2.57`, macOS arm64. |
| Secret handling | No `.env` file was read, displayed, or executed. No credential-bearing code was run. |
| Provider access | No live Jira, Linear, ACLI write, MCP call, or remote service was used. |

## EVIDENCE

### Final integrated deterministic validation (`4be69db`)

| Check | Result |
| --- | --- |
| `CLOWDER_LINEAR_LIVE=0 dev/scripts/validate.sh` | Passed (`Clowder validation passed.`, exit 0). |
| Syntax, schema, and static gates | `bash -n`, `jq empty`, Ruby `YAML.safe_load`, Python `tomllib`, non-empty Markdown, `receipt-publication.py --check`, `shellcheck`, and `node --check` (including `scripts/assignment-batch.mjs`) all passed. |
| Node test suite | 199 passed, 0 failed (`linear-*.test.mjs`, `jira-assignee.test.mjs`, `assignment-batch.test.mjs`, `assignment-batch-cli.test.mjs`, `chore-lifecycle.test.mjs`). |
| Bats test suite | 24 local passed, 2 live skipped (`CLOWDER_LINEAR_LIVE=0`). |
| Portable and Jira suites (`dev/tests/run.sh`) | `jira mutation tests passed`, `jira entity mutation tests passed`, `portable script tests passed` (including updated Product Manager Feature-or-Chore closure assertion). |

### Resolution of B1, B2, durable replay, and Chore lifecycle

- **B1 resolved:** `node scripts/assignment-batch.mjs preview` and `apply` now execute end to end for both Jira (via `scripts/tracker-mutate.sh` -> `scripts/jira-edit-mutate.sh` -> `acli`) and Linear (via `LinearAdapter.previewMetadata` and `LinearAdapter.applyMetadata`), writing digest-bound plans and durable receipts outside the consumer repository. Preview performs zero writes. Logical Jira descriptions strip the trailing `CLOWDER_JIRA_CREATION` marker before edit validation while preserving it on write. Administrative assignee edits on already-`Done` Linear cards no longer fail the transition-only delivery-proof guard.
- **B2 resolved:** `already-matched` entries reread the live card snapshot during apply and fail with `stale-card-snapshot` (exit 2, zero writes) if the assignee or protected state drifted after preview.
- **Durable replay bound to mutation receipt:** Retrying an already-applied `change` entry returns `replayed` only when a verified durable receipt exists for the exact `mutation-id`, `plan-digest`, card identifier, and target assignee. An out-of-band assignee change to the target without a matching receipt is rejected as `stale-card-snapshot`.
- **Chore lifecycle verified (`dev/tests/chore-lifecycle.test.mjs`):** Both Linear and Jira fixtures pass `start-feature.sh --work-type Chore`, `check-feature.sh`, verified root closure (`To Do -> Done`, `Complete`, `Product Manager` authority, including root Chore with no Subfeatures in Jira), rejection of a `Chore` created as a child before provider writes, `Subfeature` parenting under `Feature` or `Chore`, and legacy configuration compatibility without `Chore` or `user`.

### Historical focal retest (`4e7b571`, superseded by `4be69db`)

| Check | Result |
| --- | --- |
| `node --test dev/tests/assignment-batch.test.mjs dev/tests/jira-assignee.test.mjs` | 9 passed, 0 failed. The batch library plan, provenance, stale-card, recovery callback, and exact Jira request checks passed. The Jira eligibility, tenant match, tenant mismatch, and missing-identity checks passed. |
| `node --test --test-name-pattern='configured Chore' dev/tests/linear-adapter.test.mjs` | 1 passed, 0 failed. A configured Chore normalizes as an independent root, and a nested Chore is rejected. |
| `./dev/tests/jira-entity-mutate.sh` | Passed. The fixture created a Chore with native Stage Parent and linked Epic grouping, and the existing Jira recovery and receipt paths passed. |

### D1 tenant binding

The tenant fixture returned an ACLI project `self` URL for `jira.example`, accepted the matching REST host, and rejected `other.example` before the REST fetch. The mismatch fetch callback throws if called, and the test passed, proving no eligibility read occurred on mismatch. A project response without a provable tenant returned `unavailable`. This accepts D1 at the deterministic eligibility boundary. Live ACLI identity and live Jira writes remain unverified.

### Chore root

The Linear focused test passed the independent-root and nested-root rejection checks. The Jira fixture passed native `Chore`, native Stage Parent, and linked Epic grouping checks. The source also includes `Chore` in the root work-type validation and closure branches. A dedicated behavioral Chore setup, closure, and merged-delivery test was not present in this focal slice, so A7 is not independently accepted by this retest. The full validator remains the next coverage source for those gates.

### Batch entrypoint probe

The following probes were run against the real script path:

```text
node scripts/assignment-batch.mjs --help
exit=0, stdout_bytes=0, stderr_bytes=0

node scripts/assignment-batch.mjs preview
exit=0, stdout_bytes=0, stderr_bytes=0

node scripts/assignment-batch.mjs apply
exit=0, stdout_bytes=0, stderr_bytes=0
```

`scripts/assignment-batch.mjs` has no `process.argv` parser, `main` function, or executable-module guard. Its exported apply functions require injected callbacks. The only production references are the `LinearAdapter` methods `previewAssignment` and `applyAssignment`. No shell entrypoint or consumer caller enumerates cards, loads a reviewed plan, calls the Jira dispatcher, or publishes a batch receipt. `scripts/tracker-mutate.sh` and `scripts/linear-mutate.sh` accept ordinary request and receipt files only.

### Independent `already-matched` replay probe

The following minimal harness created a valid plan whose target assignee was `user:new`, then returned a changed current card with assignee `user:other` from `readCard`:

```text
{"reads":0,"result":{"kind":"clowder-assignment-result","schema-version":1,"provider":"linear","result":"passed","entries":[{"card-id":"TEAM-1","status":"already-matched"}]}}
```

The plan was reported as passed without calling `readCard`. The probe is deterministic and red-capable. It exercises the exact `already-matched` branch of `applyAssignmentPlan` without a provider or secret. The expected result is a stale or conflicted entry, not a successful `already-matched` result.

### Recovery and receipt limitation

The library test exercises recovery through a fake `applyAssignee` callback and an in-memory card map. The Jira entity fixture independently verifies the normal Jira edit receipt and replay machinery. The batch-specific path does not reach that adapter in this branch because `applyJiraAssignmentPlan` requires a caller-supplied `mutate` callback and `applyLinearAssignmentPlan` requires a caller-supplied adapter and external receipt path. Therefore no batch-specific real receipt or recovery proof exists until the missing consumer entrypoint is implemented.

## DECISIONS

- Accept deterministic verification of A1 through A8 at `4be69db`.
- Close B1 and B2 as resolved and verified in the integrated suite.
- Keep live Jira and Linear acceptance explicitly pending authorized disposable targets and separate human approval.
- Do not push, merge, or mutate any live tracker.

## DEFECTS

### B1, P1, batch preview and apply have no executable consumer entrypoint

**Reproduction.** Run `node scripts/assignment-batch.mjs --help`, `node scripts/assignment-batch.mjs preview`, or `node scripts/assignment-batch.mjs apply`. Each exits successfully with no output. Search the real consumers for `assignment-batch`, `applyAssignmentPlan`, `applyLinearAssignmentPlan`, `applyJiraAssignmentPlan`, `previewAssignment`, and `applyAssignment`. Only library exports and the `LinearAdapter` methods are found.

**Observed.** No command accepts provider configuration, enumerates managed Jira or Linear cards, writes an external plan artifact, invokes the Jira or Linear adapter, or publishes a per-card receipt and batch summary. The tests call functions with manually injected readers, writers, adapters, and receipt callbacks.

**Expected.** A documented preview operation must produce a digest-bound plan from real consumer configuration and provider discovery. An explicit apply operation must consume that plan, call the provider adapter for each eligible card, reread it, and publish durable receipts through the existing provider boundaries.

**Impact.** A consumer cannot execute A4 or A5 through Clowder's normal workflow. The tested library seam does not prove provider writes, recovery, or receipts. This is a P1 blocker for the assignment workflow.

**Required disposition.** Developer adds a real preview and apply entrypoint, wires both providers and the external plan and receipt contract, documents its arguments, and adds an end-to-end fixture that reaches each adapter without a manually supplied callback.

### B2, P1, `already-matched` entries skip the required reread

**Reproduction.** Build a plan for a card whose preview assignee is `user:new`. Before apply, make `readCard` return the same card with assignee `user:other`. The independent probe above records `reads=0` and returns `result=passed` with `status=already-matched`.

**Source.** `applyAssignmentPlan` short-circuits `entry.classification === 'already-matched'` before calling `readCard`. The Technical Design requires apply to reread every entry immediately before writing, and TEST_PLAN cases A7 through A10 require changed assignee and stale-plan protection.

**Expected.** Apply rereads the card and reports a stale or conflicted entry when the assignee changed after preview. It must not report a successful batch when the entry was not verified.

**Impact.** A reviewed plan can report full success while the card no longer has the configured assignee. This is a P1 integrity defect in A4 and A5, even though no incorrect write occurs.

**Required disposition.** Developer rereads `already-matched` entries, verifies the complete preserved snapshot and current assignee, and adds a regression case that fails on the current head and passes after the fix.

## ASSUMPTIONS

- The approved Jira REST capability remains read-only and receives authentication outside the repository. No credential value was inspected or persisted.
- D1's ACLI project `self` URL is the intended stable tenant identity for the configured provider session. This is accepted only in the deterministic fixture until live verification.
- The assignment plan's external artifacts and receipts are required to remain outside the product repository, as required by the design.

## RISKS

- The missing batch entrypoint leaves the core existing-card assignment outcome unexecutable and prevents real receipt and recovery verification.
- The `already-matched` short-circuit can hide assignee drift and produce a false `passed` batch result.
- Chore root mapping is covered, but independent lifecycle, setup, closure, and merged-delivery behavior remains unverified by this focal slice.
- Live Jira tenant, authentication, and provider write acceptance remain blocked by the explicit no-live boundary.

## QUESTIONS

- Which supported command should own the provider-neutral preview and apply operations, and where should it persist the external plan and per-card receipts?
- Should a changed `already-matched` assignee be classified as `stale-card-snapshot` or a distinct conflict reason?

## NEXT_GATE

Developer remediates B1 and B2, adds real-consumer adapter and receipt fixtures, and adds the Chore setup, gate, closure, and delivery regression. Tester reruns the focal checks, then the Orchestrator runs the full validator. Live Doctor and read-only preview remain separate, explicitly authorized gates.
