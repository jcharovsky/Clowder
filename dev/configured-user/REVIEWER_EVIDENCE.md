# Configured assignment and independent Chore Reviewer evidence

## STATUS

Accepted for local deterministic scope at `4be69db5f2c3d660bbd99a07c230b7c64371c224` on `feat/linear-compatibility`, 2026-12-14T17:00:06Z. No P0 or P1 blockers remain in the deterministic implementation or test suite. Live Jira and Linear tracker runs, push, and merge remain gated on separate human authorization.

## SOURCES

- `dev/configured-user/PRD.md`, `TECHNICAL_DESIGN.md`, `TEST_PLAN.md`, `ADR-001-jira-assignee-eligibility.md`, and `HANDOFF.md`.
- `dev/configured-user/TESTER_EVIDENCE.md` and full validator execution output at `4be69db`.
- Final implementation diff on `feat/linear-compatibility`, including `scripts/assignment-batch.mjs`, `scripts/jira-assignee.mjs`, `scripts/jira-mutate.sh`, `scripts/jira-edit-mutate.sh`, `scripts/jira-entity-mutate.sh`, `scripts/jira-relationship-mutate.sh`, `scripts/linear-adapter.mjs`, `README.md`, `dev/scripts/validate.sh`, and `dev/tests/`.

## OUTPUTS

- This independent Reviewer acceptance record for `4be69db`.
- No live tracker, push, or merge action was executed.

## EVIDENCE

- **Authority and ownership preservation:** Configured `jira.user` and `linear.user` remain assignee metadata only; `To Do` stays unowned, active player Statuses keep their Active Owners, and `Done` stays terminal. Administrative assignee edits on `Done` cards require `Orchestrator` in both Jira and Linear, while transition-to-`Done` delivery-proof validation remains strictly enforced for `operation === 'transition'`.
- **Provenance and fail-closed boundaries:** Batch preview and apply require positive consumer provenance or an explicit reviewed allowlist with reason and evidence. `already-matched` entries reread live snapshots and reject drift before reporting success. Replay verifies a durable receipt bound to the exact `mutation-id`, `plan-digest`, card ID, and target assignee. Jira REST eligibility binds the REST host to the ACLI project `self` tenant before issuing any read and fails closed without external authentication.
- **Chore root parity and backward compatibility:** `Chore` is accepted as an independent root with Feature-equivalent setup, gates, and `Product Manager` closure in both providers, can own `Subfeature` and `Bug` children, cannot be created as a child, and can close with zero Subfeatures when decomposition is unnecessary. Legacy configurations without `user` or `Chore` mappings remain readable for existing work types.
- **Verification and operational docs:** `CLOWDER_LINEAR_LIVE=0 dev/scripts/validate.sh` passed completely (199 Node tests, 24 local Bats tests, 2 live Bats tests skipped, Jira mutation and entity suites, and portable `dev/tests/run.sh`). `README.md` documents `--work-type Chore` and the external `assignment-batch.mjs` preview/apply workflow.
- **Secret hygiene:** No `.env` file was read or executed; no credentials, tokens, or raw provider payloads are stored in configuration, plans, receipts, or evidence.

## DECISIONS

- Accept `4be69db` for local deterministic completion on `feat/linear-compatibility`.
- Authorize the pre-approved local cleanup of the redundant `feat/configured-user` branch after verifying ancestry and tracked `PRD.md`.

## ASSUMPTIONS

- Live Jira REST eligibility, live Jira ACLI writes, and live Linear MCP charter tests will be executed only after the user authorizes disposable sandbox targets.

## RISKS

- Live provider behavior (real ACLI tenant payloads, real Jira REST auth/pagination, and real Linear MCP endpoints) is verified through deterministic fixtures only until authorized live sandbox testing runs.

## QUESTIONS

- None for local acceptance.

## NEXT_GATE

- Local branch cleanup (`feat/configured-user` deletion), followed by user authorization for any live sandbox test, push, or pull request merge.
