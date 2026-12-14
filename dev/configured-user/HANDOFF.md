# Configured User and Chore handoff

## Resume here

Continue in the `Clowder-stable-skills` worktree on `feat/linear-compatibility`. The user requested a pause at a local commit before credits ran out. Git authorization is local commits only. Use fixtures for verification. The user approved the official Jira REST eligibility read, with authentication supplied outside the repository and all Jira writes through ACLI. Live tracker tests, push, and merge require separate authorization. Never read or execute code that loads a `.env` file.

## Approved scope

- Configure a human assignee separately from the Clowder Active Owner. Jira gains assignment at creation, eligibility in Doctor, and a provider reread before issuing success. Linear already has the creation behavior.
- Reassign existing managed cards in Jira and Linear by preview and explicit apply, including eligible cards in `Done`. Bind the plan to the consumer repository, provider scope, target account, and expected card state. Preserve content, workflow, hierarchy, and evidence. Report drift and unresolved cards, and retry using verified receipts.
- Add `Chore` as an independent root in both trackers, with the same branch, artifacts, testing, review, merge, and closure gates as a Feature. A Chore itself is never a subissue. Examples approved by the user include tracker migrations and database migrations.
- After implementation and local acceptance, delete the local `feat/configured-user` branch. Its tip `1c3ec32` is an ancestor of `feat/linear-compatibility`. The approved PRD is tracked in the target branch. The original draft still exists as an untracked file in the separate `main` checkout.

## Durable work

| Evidence | Commit or file |
| --- | --- |
| Approved scope and original gaps | `2f89e19`, [PRD](PRD.md). |
| Architecture and approved read boundary | `fd16098`, `0cc1571`, [design](TECHNICAL_DESIGN.md), [ADR-001](ADR-001-jira-assignee-eligibility.md). |
| Tests and independent findings | `6116522`, `c96d7d8`, `91a41fd`, [test plan](TEST_PLAN.md), [Tester evidence](TESTER_EVIDENCE.md). |
| Jira creation and eligibility | `d7ff852`. Focal Jira and Linear tests passed. |
| Independent Chore root | `c2fbd32`. Jira creation, Linear adapter and a setup dry run passed. The full Chore lifecycle is still to be verified independently. |
| Batch core and Jira site binding | `4e7b571`. Focused batch and eligibility fixtures passed. Tenant mismatch D1 was rejected before the REST call in the independent retest. |

## Safe checkpoint `44e212c`

`44e212c` preserves the executable `preview` and `apply` commands, provider discovery and adapter wiring, and the B2 fix that rereads already-matching cards. Developer reported 10 focal assignment and Jira tests passing and JavaScript syntax validation passing.

The Jira CLI fixture still fails before the mutation reaches ACLI edit and produces no receipt. Start by reproducing that failure with `node --test dev/tests/assignment-batch-cli.test.mjs`. Trace the exit to the dispatcher boundary, then verify the same fixture calls the existing Jira edit path and verifies the resulting assignee. The CLI checkpoint has not passed the full validator or independent acceptance. The previous fixture-only and portable results apply to their recorded heads.

## Remaining acceptance

1. Run the batch CLI end to end with Jira and Linear fixtures. Confirm that preview performs zero writes, apply reaches the real adapter entry points and produces durable receipts, and a previously matching card that drifts cannot yield success. Confirm a retry of an already applied change ties success to the same durable mutation rather than to the target assignee alone.
2. Verify that a Chore can use the existing setup, gates, and verified closure path in both providers. Use a fixture for delivery and closure and confirm that a Chore cannot be created as a child. Check that legacy mappings still support their existing work types.
3. Run `CLOWDER_LINEAR_LIVE=0 dev/scripts/validate.sh` on the final code. At `4e7b571`, 189 Node and 24 local Bats tests passed, two live tests were skipped, and the portable check stopped at `dev/tests/run.sh:227` because it expected the previous Product Manager closure wording. Include the batch CLI tests in the integrated suite and make the portable assertion match the Feature-or-Chore authority.
4. Record independent Tester and Reviewer acceptance against the final code. Update operational guidance and the PRD implementation status with the verified results. Live tests remain pending authorized sandbox targets. Treat a newly discovered concrete blocker as open work.
5. Once the scoped work is accepted, run the following from the target worktree. The second check ensures that deleting the old name cannot orphan unique history. The deletion is already authorized by the user after implementation.

   ```sh
   git ls-files --error-unmatch dev/configured-user/PRD.md
   git merge-base --is-ancestor feat/configured-user HEAD
   git branch -d feat/configured-user
   git status --short --branch
   ```
