# Configured assignment and independent Chore test plan

This plan verifies the provider-neutral configured assignee workflow and the independent `Chore` work type described by `PRD.md` and `TECHNICAL_DESIGN.md`. It extends the accepted Linear compatibility baseline without repeating its delivery-reconciliation contract. Tests use sanitized deterministic Jira and Linear fixtures first. Live acceptance remains opt-in and requires an authorized disposable target.

## Test identity and evidence

| Field | Value |
| --- | --- |
| Baseline | `909fe1d` and the accepted Linear compatibility head. |
| Feature scope | `dev/configured-user/PRD.md` and `TECHNICAL_DESIGN.md`. |
| Providers | Jira through the Clowder ACLI adapter and Linear through the official MCP adapter. |
| External artifacts | Assignment plans and per-card receipts remain outside the repository. |
| Required evidence | Request or command capture, sanitized snapshot, plan digest, mutation receipt, provider reread, and zero-write observation for rejected cases. |

The Tester records the exact head, command, fixture revision, test result, environment, and limitation for every executed case. A passing Developer fixture is not independent acceptance. No test reads `.env`, invokes code that loads it, or persists credentials.

## Acceptance matrix

| ID | Case | Expected oracle | Priority |
| --- | --- | --- | --- |
| A1 | Preserve a legacy configuration without `user` and run offline Doctor. | The configuration remains readable, the diagnostic identifies migration, and no tracker call occurs. | P0 |
| A2 | Configure a valid Jira account ID and a valid Linear user UUID. | Schema, onboarding, and live-capability seams accept the opaque identifiers without persisting email, token, or raw provider responses. | P0 |
| A3 | Resolve Jira assignee through the approved official REST read as eligible, missing, inactive, ambiguous, unavailable, and unauthorized. | Doctor returns distinct sanitized outcomes and performs zero writes. Missing authentication, an unavailable endpoint, or malformed responses block managed Jira writes. | P0 |
| A4 | Create every supported Jira card type with a configured assignee. | The request carries the configured account, the reread confirms it, the receipt binds it, and an uncertain retry does not create a duplicate. | P0 |
| A5 | Preview existing Jira and Linear cards in `To Do`, active player Statuses, and `Done`. | The read-only plan classifies `already-matched`, `change`, and `unresolved`, including completed cards, without mutation. | P0 |
| A6 | Apply a reviewed plan for Jira and Linear. | Each changed card receives only the native assignee update. Status, Lifecycle Phase, content, labels, hierarchy, Resources, comments, and handoff evidence remain equal by snapshot. | P0 |
| A7 | Change the configured user after preview. | The old plan digest and target are rejected before a provider write. A new preview is required. | P0 |
| A8 | Change a card's assignee, Status, Lifecycle Phase, hierarchy, content, or provenance after preview. | The apply rejects that entry as stale or conflicted before writing. Other verified entries remain replayable. | P0 |
| A9 | Discover a foreign-scope card, ambiguous legacy card, archived card, or uneditable card. | The plan marks it unresolved with a reason. It cannot enter apply without an exact reviewed identifier, provenance, and scope evidence. | P0 |
| A10 | Replay an applied plan and retry after a timeout. | The same plan digest and mutation ID return `replayed` or `recovered`, verify the target assignee, and issue no second assignment. | P0 |
| A11 | Configure a missing, duplicate, inactive, or unsupported Chore mapping. | Doctor and creation fail before provider writes. Existing Feature, Subfeature, and Bug mappings remain readable. | P0 |
| A12 | Create and read a Jira Chore and a Linear Chore. | Each is a root work item with its configured assignee, priority where applicable, canonical type, initial Status and Lifecycle Phase, and independent manifest. | P0 |
| A13 | Attempt to place a Chore under a Feature, Subfeature, or Bug. | Hierarchy validation rejects the request before provider mutation. | P0 |
| A14 | Run a Chore through Testing, Review, Ready for Merge, merge, and closure. | It uses the same evidence, CI, approval, delivery, and closure gates as a Feature. The configured assignee does not become Active Owner or approver. | P0 |
| A15 | Run existing Linear compatibility and Jira regression suites after the changes. | All baseline tests remain green, including Linear delivery reconciliation and Jira create, edit, relationship, transition, recovery, and closure cases. | P0 |

## Provider fixture contract

Fixtures expose only sanitized provider identities and record every attempted write. Each card includes public ID, provider scope, type, Status, Lifecycle Phase, parent relationships, assignee, content and relationship digests, Resources, and provenance. Fixture responses support pagination, archived cards, timeout after write, and reread drift.

Jira fixtures cover ACLI `workitem create --assignee`, exact-key `assign` or `edit --assignee`, `workitem view`, and the approved official REST assignable-user read. The REST seam returns an account ID and a sanitized status, and its test boundary receives an external authentication handle without exposing its value. It never relies on the authenticated CLI account.

Linear fixtures reuse the existing adapter service and MCP tool boundary. They cover active human membership, assignee-only metadata edits, native parent enumeration, completed issues, and the configured `Chore` label. They do not duplicate the existing delivery charter.

## Negative, recovery, and security cases

- Reject a plan whose provider, project or team, target account, source configuration digest, scope, or expected snapshot differs from the current state.
- Reject a plan entry when the current assignee changed after preview, even if the requested target is still eligible.
- Reject a plan entry whose repository marker, Feature or Chore manifest, Stage or project scope, or explicit legacy allowlist is missing or conflicts with another consumer.
- Reject an apply before the provider call when the eligibility reader is unavailable, returns multiple accounts, identifies an inactive account, or returns malformed data.
- Reject an apply before the provider call when the official REST reader has no external authentication, returns an authentication error, returns multiple accounts, identifies an inactive account, or returns malformed data. The diagnostic must distinguish unavailable capability from an ineligible account without exposing response bodies or credentials.
- Simulate a timeout after assignment and verify the exact card by reread before accepting recovery. Do not retry with a new mutation ID.
- Reuse a mutation ID with a different target or plan digest and verify rejection with the original journal intact.
- Verify that diagnostics, plans, receipts, and logs contain identifiers and hashes only. They must not contain tokens, OAuth material, raw provider responses, full descriptions, or full comments.
- Verify that onboarding, offline Doctor, preview, and configuration changes perform no remote card mutation.
- Verify that assignment preserves a `Done` card and its `Complete` phase without reopening or changing its Active Owner.

## Chore gate cases

| Case | Expected result |
| --- | --- |
| Root Chore with no children. | It owns its own artifacts, branch or worktree, pull request, delivery scope, and closure evidence. |
| Root Chore with Subfeatures and Bugs. | Children follow the existing provider hierarchy below the Chore. The Chore itself has no Feature parent. |
| Chore missing PRD, review, CI, merge approval, or verified receipt. | The corresponding gate blocks and no terminal transition is accepted. |
| Chore in `To Do` and in a player Status. | Status controls execution ownership. The configured assignee remains independent metadata. |
| Existing configuration without Chore mapping. | Existing types remain readable and a Chore request reports migration without a provider write. |

## Execution order and commands

1. Validate the changed schemas, shell syntax, JavaScript syntax, and Markdown files.
2. Run the configured deterministic validation script with live integrations disabled.
3. Run focused assignment, Jira, Linear, Chore, recovery, and preservation tests.
4. Run the complete preserved Jira and Linear suites.
5. Run live Doctor and read-only preview against an authorized disposable target only after the external authentication capability is approved.
6. Apply one approved disposable Chore and one existing-card assignment, capture the receipts, and verify cleanup through a reviewed reversible operation.

The live Jira eligibility reader is approved to use the official REST endpoint, while all Jira writes remain in ACLI. The external client must supply authentication outside the repository. If that read capability is unavailable or unauthenticated, live Jira Doctor and managed writes must fail closed. Fixture coverage verifies both authenticated success and the no-auth diagnostic before any live target is considered.

## Tester handoff

The handoff records `STATUS`, `SOURCES`, `OUTPUTS`, `EVIDENCE`, `DECISIONS`, `ASSUMPTIONS`, `RISKS`, `QUESTIONS`, and `NEXT_GATE`. The Tester does not merge, deploy, mutate a live tracker without explicit target authorization, or treat an assignment write as proof of eligibility.
