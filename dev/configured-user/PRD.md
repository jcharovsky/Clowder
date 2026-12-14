# Configured tracker user and Type

| Field | Value |
| --- | --- |
| Tracker Feature | Extension of feat/linear-compatibility for provider assignment parity and the Chore type. |
| Artifact Status | Deterministic implementation and verification accepted at `4be69db` (live tracker verification pending authorized disposable targets). |
| Baseline | 909fe1d, which contains the current Linear compatibility and reconciliation implementation. |
| Source requests | Configure one human account for managed cards, apply it to new and existing cards, and add a canonical Chore type for maintenance work. |

## Scope and baseline

The Linear creation portion of the configured-user request is already covered by feat/linear-compatibility. The project schema accepts an optional human linear.user, Doctor validates active team membership, new managed issues receive that assignee and an explicit priority, and the adapter rereads the result. Linear native hierarchy, delivery scope, recovery, and post-merge reconciliation remain governed by the existing compatibility contract. This Feature must not duplicate or fork those behaviors.

The remaining scope extends the same contract to Jira and adds batch preview and apply for existing managed cards in both providers. Linear Compatibility's post-merge delivery reconciliation and individual metadata preview do not satisfy this assignment-change workflow. The implementation must first verify what the installed ACLI supports for assigning and rereading work items. Its current help output exposes work-item creation and assignment through the account context but does not expose a dedicated user-discovery command. That gap is a technical validation item for Architect and must not be treated as evidence of eligibility.

## Problem

Consumers need a stable human account on managed tracker cards while Clowder's Active Owner continues to come from the canonical Status. Existing cards may predate the setting, may belong to another consumer in the same provider scope, or may have ambiguous provenance. Maintenance work also needs one canonical Chore type across Jira and Linear without changing the meaning of Status or Lifecycle Phase.

## Actors and workflow

The consumer operator selects one active, assignable human account in provider configuration. Clowder writes that account to the native assignee field on new cards and reports it after reread. A later configuration change uses a read-only preview followed by an explicit apply. The apply uses the tracker dispatcher, durable mutation evidence, expected-state checks, and idempotent replay.

The configured account has no Clowder approval or execution authority. To Do remains unowned, player Statuses retain their Active Owners, and Done remains terminal. Assignment preserves Status, Lifecycle Phase, content, labels, hierarchy, Resources, and prior handoff evidence.

## Observable behavior

- A provider configuration can contain one human user reference. Existing configurations without that field remain readable and require migration before managed writes.
- Live Doctor verifies provider-specific eligibility without changing tracker state. Offline Doctor distinguishes local syntax and scope checks from live account validation.
- Jira creation assigns the configured account and rereads the native assignee. Linear keeps its existing verified behavior.
- A provider-neutral preview identifies existing managed cards that already match, need assignment, or cannot be proven to belong to this consumer. It covers Jira and Linear, including completed cards. A legacy card can enter the scope only through an explicit exact-identifier confirmation with durable reason and evidence.
- Provider-neutral apply rereads configuration, identity, provenance, scope, and expected assignee before each write. It changes only the native assignee and verifies the result. It reuses each provider's existing mutation and receipt contract.
- Completed cards remain Done with their existing Lifecycle Phase in both providers. Archived or uneditable cards are reported as unresolved.
- A canonical Chore value is independent of Status and Lifecycle Phase. Jira maps it to its native issue type. Linear maps it through the configured work-type label group. Existing Feature, Subfeature, and Bug mappings remain valid and unrelated labels are preserved.
- Chore is an independent maintenance work item, never a Subfeature. It uses the same branch, artifact, testing, review, merge, and closure gates as a Feature. Examples include a Jira-to-Linear migration and a database migration.

## Acceptance outcomes

- [x] A1. Existing Linear creation assignment, priority, hierarchy, delivery scope, and post-merge reconciliation tests remain green while this Feature adds the separate batch assignment workflow.
- [x] A2. Jira configuration persists an explicit account reference, and live Doctor distinguishes unknown, inactive, ambiguous, unavailable, and eligible accounts without exposing credentials or mutating Jira.
- [x] A3. New Jira cards receive the configured assignee for every supported card type. The request, reread, receipt, and retry path prove the assignment and prevent duplicate cards after uncertainty.
- [x] A4. Preview and apply support existing managed Jira and Linear cards, including completed cards, with positive consumer-scope evidence, expected-state checks, durable receipts, idempotent replay, and unresolved-card reporting. Changing user requires a new preview and explicit apply.
- [x] A5. Assignment changes preserve Status, Active Owner, Lifecycle Phase, content, labels, hierarchy, Resources, and handoff or closure evidence in both providers. A concurrent assignee or scope change blocks the apply before writing.
- [x] A6. Jira and Linear recognize exactly one canonical Chore value, validate its provider mapping, preserve existing canonical types and unrelated labels, and reject missing or ambiguous mappings before provider writes.
- [x] A7. A Chore can be created and assigned as an independent maintenance work item, then pass the ordinary Clowder testing, review, merge, and closure gates without an authority bypass.
- [x] A8. README, Doctor help, provider contracts, schemas, role guidance, deterministic fixtures, Jira regressions, and Linear regressions describe and verify the final behavior.

> Verification note: A1 through A8 are verified deterministically at `4be69db` (`CLOWDER_LINEAR_LIVE=0 dev/scripts/validate.sh`: 199 Node tests, 24 local Bats tests, Jira mutation/entity suites, and portable script suite passed; 2 live Bats tests skipped). Live Jira and Linear runs remain pending authorized disposable targets.

## Constraints and dependencies

- Jira continues to use ACLI through the Clowder Jira dispatcher. No direct ACLI mutation is allowed outside the adapter contract.
- Architect must verify the installed ACLI's assignment and reread capabilities. The absence of a dedicated user-discovery subcommand is an open implementation constraint, not permission to infer a user from the authenticated account.
- Linear remains governed by the existing compatibility contract. This Feature changes only shared configuration or genuinely missing behavior.
- Credentials and OAuth material remain in external integrations and never enter configuration, logs, receipts, prompts, or versioned artifacts.
- Existing card reconciliation is opt-in through preview and apply. Onboarding and Doctor alone never change tracker cards.
- Git push, merge, deployment, live Jira writes, and live Linear writes require their existing human approvals and authorized targets.

## Compatibility, rollout, and rollback

Configurations without user remain readable. Adding or changing the field produces no remote mutation until the operator applies a reviewed preview. A failed, uncertain, or partially completed apply records the affected IDs and supports replay without overwriting newer assignees. Reverting the implementation leaves provider cards unchanged and requires rerunning the local regression suite.

Existing Linear creation and post-merge behavior is accepted as baseline evidence from the reconciliation work. New tests must add and independently verify the Linear batch assignment workflow, while proving that the Jira slice does not weaken Linear or Jira compatibility.

## Non-goals

- Duplicating the Linear adapter, Linear delivery reconciliation, or its live charter.
- Synchronizing Jira and Linear or migrating cards between providers.
- Provisioning accounts, workflow states, labels, or provider types automatically.
- Making the configured human account an Active Owner or approval authority.
- Applying reassignment to existing cards without an explicit preview and apply.

## Implementation order

1. Architect verifies Jira assignment, reread, user eligibility, and native Chore support in the installed ACLI and records any provider limitation.
2. Developer implements the shared Jira configuration and assignment contract, preserving the existing Linear seams.
3. Developer adds provider-neutral Chore mapping as an independent maintenance work item with Feature-equivalent gates.
4. Tester verifies new-card assignment, Jira and Linear preview and apply, concurrency and replay, Chore mapping, and Jira regressions independently.
5. Reviewer checks authority, provenance, preservation, compatibility, and evidence before the Feature can enter its normal merge gates.
