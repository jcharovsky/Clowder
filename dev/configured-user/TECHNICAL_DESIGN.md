# Configured assignment and independent Chore

| Field | Value |
| --- | --- |
| Scope | Extend the existing Linear compatibility branch with provider-neutral assignee reconciliation, Jira assignment parity, and a first-class independent `Chore` work item. |
| Baseline | `909fe1d`, plus the approved product scope in `dev/configured-user/PRD.md` at `2f89e19`. |
| Status | Architecture proposal. Batch assignment and Jira tenant-identity seams are implemented, independent acceptance remains pending. |
| Provider boundary | One configured tracker per consumer. Jira uses the Clowder ACLI adapter. Linear uses the existing official MCP adapter. |

## Decisions

The configured account is a human tracker assignee. It does not become a Clowder Active Owner, approval authority, or role executor. Status continues to determine the active player. `To Do` remains unowned and `Done` remains terminal.

Assignment reconciliation is a provider-neutral batch workflow with two explicit operations. `preview` is read-only and produces a digest-bound plan. `apply` consumes that exact plan, rereads every card and configuration, mutates only the native assignee, and emits one receipt per card plus a batch summary. Onboarding and Doctor never change existing cards.

`Chore` is a root maintenance work item. It is never a child of a Feature. It owns the same PRD, Technical Design, Test Plan, branch or worktree, pull-request, Testing, Review, merge, and closure gates as a Feature. A Chore may decompose its own implementation into Subfeatures and Bugs under the existing provider hierarchy. The examples in the product decision are tracker migration and database migration.

## Provider capability contract

The shared assignment layer consumes this interface and never calls ACLI or MCP directly.

```text
resolveAssignee(config) -> EligibleAssignee
enumerateManagedCards(scope) -> CardSnapshot[]
previewAssignment(snapshot, target, provenance) -> AssignmentPlan
applyAssignment(planItem, expected, target, evidence) -> AssignmentReceipt
```

`EligibleAssignee` contains only a provider-specific stable identifier, a sanitized display label for diagnostics, and an eligibility receipt digest. It never contains a token, email address unless the provider requires it, or raw provider responses. `CardSnapshot` contains the public card ID, provider scope, work type, Status, Lifecycle Phase, native hierarchy, assignee identifier, content and relationship digests, and a provenance classification.

`AssignmentPlan` is an external JSON artifact. It includes `schema-version`, provider, consumer scope, source configuration digest, target assignee digest, generation time, a plan digest, and entries classified as `already-matched`, `change`, or `unresolved`. A change entry records the exact expected card snapshot and the evidence that ties the card to this consumer. The plan does not store credentials or full descriptions.

The apply command rejects a plan when its source configuration, target user, provider, scope, or digest differs from the current configuration. It rereads each entry immediately before writing. A changed Status, Lifecycle Phase, parent, content digest, native assignee, or provenance blocks that entry before the provider call. The batch can finish with `changed`, `already-matched`, and `unresolved` entries, but reports a partial result and never reports full success when an entry was not verified.

Each entry uses a stable mutation ID derived from the batch ID, provider, and public card ID. The provider adapter writes an intent record, applies only the assignee change, rereads the card, records completion, and publishes a receipt outside the repository. A retry with the same plan digest and mutation ID is `replayed` or `recovered`. A different plan, target account, or expected snapshot is rejected.

## Configuration

The configuration keeps provider-specific account references under the selected provider. Linear keeps its existing UUID `linear.user`. Jira adds `jira.user` as an opaque account identifier accepted by Jira's assignment API, preferably the account ID returned by Jira rather than a display name or authenticated-account alias. The value is configuration data, never a secret. A legacy email reference may be accepted only by an explicit migration command that resolves it to one account ID and rewrites the reviewed configuration.

New configuration fields are additive. Existing configurations without a user remain readable, but managed creation and assignment writes require migration. A user change invalidates prior assignment plans and requires a new preview and explicit apply.

`Chore` is added to the canonical provider type map. Jira's `required-work-types` accepts `Chore` and maps it to the native Jira issue type. Linear's `type-labels` accepts `Chore` in the configured work-type label group. New configurations must define an active, unique mapping. Existing configurations retain the three current mappings and remain readable until a Chore is requested. Doctor reports the missing Chore mapping only when the consumer opts into Chore support.

The Feature manifest gains an optional `feature.work-type` with `Feature` as the read-time default and `Chore` for new independent maintenance work. The existing Feature setup and gate commands remain compatible. A generic setup option may create either root type, while the existing Feature command continues to produce `Feature` manifests.

## Jira capability and adapter design

The installed ACLI confirms the following capabilities locally.

- `jira workitem create` accepts `--assignee` with an email or account ID.
- `jira workitem edit` accepts `--assignee` and can target an exact key.
- `jira workitem assign` accepts an exact key and an account ID.
- `jira workitem view` returns `assignee` by default, so post-write reread is available.

The ACLI help exposes no read-only user or assignable-user discovery command. The adapter must therefore never infer Jira eligibility from the authenticated ACLI account, a display name, or a successful assignment attempt. To satisfy the PRD's unknown, inactive, ambiguous, and eligible Doctor outcomes, implementation needs one of these approved provider capabilities.

1. An official authenticated Jira REST read for assignable users, scoped to the configured project, using the external client authentication already authorized for the consumer.
2. A future ACLI command that exposes the same assignable-user query and account identity.

The approved implementation uses the official read-only endpoint with `jira.rest-base-url` or the externally supplied `CLOWDER_JIRA_REST_BASE_URL`, plus the externally supplied `CLOWDER_JIRA_REST_AUTHORIZATION` header. Clowder never reads a `.env` file or persists either value. Until the capability is available and authenticated, live Jira Doctor reports `eligibility-unavailable` and blocks new managed Jira writes. The deterministic adapter can still exercise create, edit, assign, reread, receipts, and recovery with sanitized fixtures. A JQL search or a successful write is not an eligibility proof.

The Jira create adapter adds the configured account to the existing `create` request and `acli jira workitem create --assignee`. It performs the eligibility read before the ACLI write when `jira.user` is configured. The Jira assignment adapter adds an explicit `assignment` operation to the dispatcher. It uses an exact key and `--assignee ACCOUNT_ID`, never a broad JQL assignment, because provenance and expected snapshots are checked per card. The reread includes `assignee` and verifies the account ID, Status, labels, content, native Parent, linked Child relations, and mutation markers. Existing create, edit, relationship, transition, journal, and receipt contracts remain unchanged for callers that do not request assignment.

## Linear assignment adapter

Linear already normalizes `assigneeId`, validates an active human team member, and supports assignee-only metadata edits through its snapshot-bound `edit` path. The batch layer reuses that path with a target that differs only in `assignee`. It does not invoke delivery reconciliation, content composition, or closure logic. A Linear plan entry must still reread the complete native hierarchy and configured project/team before inclusion.

Linear creation continues to require `linear.user`, priority, and the existing scope. A Chore uses the same `create` request with a top-level `parent: null`, the configured milestone policy, the `Chore` type label, the configured assignee, and an explicit priority. Chore children, if present, follow the existing Subfeature and Bug hierarchy beneath that root.

## Provenance and managed-card discovery

Provider scope alone is insufficient when several consumers share a project. New cards retain their existing creation marker and receipt identity. The batch discovery combines that marker or a versioned Feature/Chore manifest reference with project, team or Stage, native hierarchy, and repository binding.

Legacy cards without positive provenance appear as `unresolved`. An operator may add an exact public card ID to a reviewed allowlist with a reason and evidence. The adapter still rereads provider scope and hierarchy and rejects a conflicting repository or tracker binding. The allowlist is part of the plan digest and cannot be silently expanded during apply.

Completed cards are eligible for assignment changes. The apply preserves `Done`, `Complete`, comments, labels, content, parent relationships, Resources, and prior handoff evidence. Archived or provider-locked cards are `unresolved` with a reason. They are never force-unarchived and never transitioned as a side effect of assignment.

## Independent Chore lifecycle

The generic Feature workflow becomes a root-work-item workflow with a `work-type` discriminator. A Chore receives its own tracker identity, artifacts, branch or worktree, pull request, and delivery scope. It starts in `To Do` with `Intake`, moves through the same role Statuses and Lifecycle Phases, and closes only after the same review, CI, merge, and evidence gates. Product Manager retains parent closure authority.

Jira Chores use the configured Stage Parent and the same Epic grouping relationship as a Feature. They have no decomposition parent. Linear Chores are top-level issues in the configured project and use a milestone when the configured policy requires one. Neither provider accepts a Chore as a child of a Feature, Subfeature, or Bug. A Chore may have Subfeatures and Bugs of its own when the decomposition is needed, and the existing closure guards treat the Chore root like a Feature root.

`Chore` must appear in type validation, creation and read normalization, setup identity, gate manifests, delivery scopes, content templates, role guidance, provider fixtures, and the provider-neutral tracker contract. Jira's legacy five-type validation and Linear's three-type validation must be migrated together so a partial mapping cannot create an untyped maintenance card.

## Failure, recovery, and security

Assignment is a serial transaction. Before a provider call, the adapter records the plan digest, expected card snapshot, and target assignee in the external journal. After an uncertain call, it rereads the exact card and accepts only the target assignee with preserved fields and a matching durable completion record. It never retries with a new mutation ID.

The batch summary records each entry's state and receipt path. A failed entry does not cause a second attempt for entries already verified. A later retry consumes the unchanged plan and skips verified entries. A plan with a new user, changed card snapshot, or altered allowlist requires a new preview.

Diagnostics use provider IDs, hashes, and error categories. They do not log raw user responses, tokens, OAuth material, descriptions, or full comments. Request and receipt artifacts remain external to the consumer repository. No implementation reads `.env` or stores provider credentials.

## Verification seams

The provider-neutral batch seam is implemented in `scripts/assignment-batch.mjs`. It produces the external `schemas/assignment-plan.schema.json` artifact, requires positive consumer provenance or an exact reviewed legacy allowlist, rechecks digest-bound snapshots before writing, and reports `passed` only when every entry is verified. Linear delegates the native assignee edit to `LinearAdapter.applyMetadata`. Jira produces an exact-card edit request with an assignee-only logical change and keeps ACLI as the write boundary.

Jira eligibility also compares the REST host with the tenant origin returned by `acli jira project view --key ... --json`. Missing or conflicting identity fails closed before the REST eligibility read or any write.

Fixtures must cover the following without live credentials.

- Jira account resolution returns eligible, missing, inactive, ambiguous, and capability-unavailable outcomes.
- Jira create and exact-key assignment capture `--assignee`, reread the account ID, and preserve all unrelated fields.
- Linear batch preview and apply change only assignee for queued, active, and completed cards.
- A stale plan, changed assignee, changed hierarchy, foreign-scope card, ambiguous legacy card, archived card, timeout, duplicate mutation ID, and replay all fail or recover before a second mutation.
- Chore creation and normalization work for both providers, with an independent root manifest and Feature-equivalent gates. A Chore nested under a Feature is rejected.
- Existing Linear delivery, hierarchy, metadata, and post-merge suites remain green. Existing Jira create, edit, relationship, transition, closure, recovery, and portable regressions remain green.

Live acceptance needs an authorized Jira sandbox or disposable project and an authenticated assignable human account. The first live run must be a read-only Doctor and preview. Apply requires explicit approval of the preview, followed by a single disposable Chore and one existing-card assignment test. Cleanup must preserve receipts and avoid deleting cards unless the provider exposes a reviewed, reversible cleanup operation.

## Implementation slices

1. Extend schemas and templates with provider account references, Chore mappings, and the root `work-type` discriminator. Keep legacy reads compatible.
2. Add a provider-neutral assignment preview/apply contract and external plan and receipt schemas.
3. Extend Jira create, exact-key assignment, reread, and receipt recovery. Add the approved read-only eligibility capability or keep live Doctor blocked with an explicit diagnostic.
4. Reuse Linear's existing metadata edit seam for batch assignment and add provenance-aware discovery.
5. Generalize root setup, content, gates, delivery scopes, closure, and role guidance for independent Chores.
6. Add deterministic fixtures and independent tests before any live provider run.

## Jira eligibility decision

The product owner approved the official Jira REST assignable-user read in [ADR-001](ADR-001-jira-assignee-eligibility.md). Authentication is supplied externally. The Jira adapter continues to use ACLI for writes. When eligibility cannot be established, Doctor reports the problem and new managed Jira writes remain blocked.
