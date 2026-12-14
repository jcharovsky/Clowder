# Linear adapter

The Linear adapter uses the authenticated official MCP server through [`linear-mcp.mjs`](../../scripts/linear-mcp.mjs). It makes deterministic tool calls without a model turn. Authentication stays in Codex configuration. The adapter does not read `.env` files, store credentials, create workflow states, or provision production projects and labels.

## Scope and metadata

One repository selects one Linear project and one team. Managed configurations may also select one human `linear.user` UUID, a `milestone-policy` (`optional` or `required`), and a positive `hierarchy.max-depth`. Discovery resolves the configured user through every page of `list_users({team, cursor, limit})`, and accepts only an exact active, non-guest human membership. It never infers this identity from the authenticated MCP account. Historical configurations without `user` remain readable during migration, but a missing `user` blocks new writes with a migration diagnostic. A journaled operation may replay when its digest and verified issue identity are present.

A project supplies the planning scope, and a project milestone supplies the Epic grouping when the policy is `required`. `Feature`, optionally mapped `Chore`, `Subfeature`, and `Bug` are issue work types. Features and Chores are roots. Subfeatures may nest under Features, Chores, or other Subfeatures up to `hierarchy.max-depth`, and Bugs are leaves under the root or Subfeature that owns the defect. Every issue and ancestor must belong to the configured project and team. A null milestone is valid under the explicit optional policy, and a non-null milestone must remain consistent through the native branch. `Stage` and `Epic` creation requests are rejected. Project and milestone provisioning are outside the issue mutation interface.

Discovery validates the seven canonical Status names and any configured `status-ids` cache. Default Linear states such as `Todo` do not satisfy `To Do`. Lifecycle Phase uses exactly one canonical hyphenated label from the configured phase group. The complete exact label list is in [TRACKER_RULES.md](../../TRACKER_RULES.md#canonical-phase-labels). Work type uses exactly one label from the configured type group. The optional `linear.type-labels` map selects native label names or UUIDs for the three canonical types. Its defaults are:

```yaml
type-labels:
  Feature: Clowder Feature
  Subfeature: Clowder Subfeature
  Bug: Clowder Bug
  Chore: Clowder Chore
```

These distinct names preserve unrelated default `Feature` and `Bug` labels. Discovery requests the complete scoped label catalog with `includeGroups: true` and `includeArchived: true`. Both configured groups and every required phase/type child must have absent or null `retiredAt` and `archivedAt`. A populated retirement or archival field makes a managed prerequisite unusable and fails health and mutations before writes. Clowder never restores or provisions these labels. Unrelated historical groups and labels remain in the UUID/name catalog so reads, edits, and phase changes preserve labels already present on issues. New issues cannot newly apply retired or archived labels. Identical create retries can still verify and replay an existing result when an unrelated label applied earlier later becomes inactive, without applying it again. All managed label names must resolve uniquely across the complete catalog because the official `get_issue` tool returns label names. Discovery reports active/historical same-name ambiguity before writing. Retirement alone does not remove an entry from discovery or resolve its name ambiguity. Native group membership is resolved from the provider's `parent` group name, or an explicit parent UUID when present. A group is never applied directly to an issue. Metadata discovery is validation only.

## Read and doctor API

The exported `LinearAdapter` accepts `{repo, config, callTool}`. `config` is the Linear section of the consumer project configuration. `callTool(request, options)` defaults to the reviewed MCP bridge and is the injectable external boundary used by the contract tests.

- `discoverScope()` resolves project, team, managed user, milestones, canonical `statuses`, `phases`, and `types`, together with the scoped label catalog. It refreshes metadata on every mutation.
- `readItem(reference)` returns the normalized issue and validates its ancestry. The normalized snapshot includes `assignee`, native `priority` (`1` through `4`), and deduplicated `resources` when the provider returns those fields. `id` is the UUID, and `identifier` is the public display reference. Either value is accepted as the input reference. Native `parentId` can contain the public identifier or UUID. The adapter resolves each reference against the returned identity, validates its complete bounded ancestry, and emits the verified parent UUID. It does not derive UUIDs from public identifiers.
- `searchItems(query)` drains provider pagination and returns validated normalized issues. Repeated or missing cursors, duplicate records, malformed JSON, tool errors, and unresolved identities fail closed.
- `mutate(request, {receiptPath})` validates and applies one mutation, then writes a new external receipt.
- `previewMetadata(issueId, desired, expected)` computes an additive, snapshot-bound metadata plan without a provider write. `desired` may contain `assignee`, `priority`, and `resourcesToAdd`.
- `applyMetadata(plan, options)` applies that plan through the normal verified `edit` transaction. It requires an actor, evidence, mutation ID, and external receipt path.

The equivalent read commands are:

```sh
node scripts/linear-adapter.mjs --repo /path/to/product --discover
node scripts/linear-adapter.mjs --repo /path/to/product --read TEAM-123
node scripts/linear-adapter.mjs --repo /path/to/product --search 'scope query'
```

Read output contains the requested issue content for callers that need exact snapshots. Mutation diagnostics, journals, durable evidence records, and receipts omit issue text. Do not capture read output for unrelated issues in logs or fixtures.

## Mutation request

[`linear-mutation-request.schema.json`](../../schemas/linear-mutation-request.schema.json) defines the strict operation-specific request. Every request includes a stable mutation ID, actor, reason, evidence, next action, and exact target snapshot. Existing issues also require an exact expected snapshot and an item reference. Snapshots use UUIDs for project, team, milestone, parent, and labels. Label UUID arrays are sorted and contain the complete set, including unrelated labels. Lifecycle Phase is the canonical hyphenated label value.

A create request has a null reference and expected snapshot, and always targets `To Do`. The following example uses placeholder UUIDs and assumes discovery has resolved them:

```json
{
  "schema-version": 1,
  "kind": "clowder-linear-mutation",
  "provider": "linear",
  "mutation-id": "scope-feature-1",
  "operation": "create",
  "actor": "Product Manager",
  "item-reference": null,
  "expected": null,
  "target": {
    "work-type": "Feature",
    "project": "00000000-0000-4000-8000-000000000002",
    "team": "00000000-0000-4000-8000-000000000001",
    "milestone": "00000000-0000-4000-8000-000000000003",
    "parent": null,
    "status": "To Do",
    "lifecycle-phase": "Intake",
    "summary": "Accepted product outcome",
    "description": "Outcome, reason, and source handoff.",
    "labels": [
      "00000000-0000-4000-8000-000000000100",
      "00000000-0000-4000-8000-000000000200"
    ],
    "assignee": "00000000-0000-4000-8000-000000000900",
    "priority": 3,
    "resources": []
  },
  "reason": "Approved scope.",
  "evidence": ["docs/features/TEAM-123-outcome/PRD.md"],
  "next-action": "Dispatch the accepted scope."
}
```

For an existing issue, remove `id` and `identifier` from the `readItem` result to obtain the expected snapshot. Copy that snapshot to `target`, then change only the fields allowed for the operation:

| Operation | Allowed change |
| --- | --- |
| `edit` | `summary`, `description`, `assignee`, `priority`, and additive `resources`. |
| `relationship` | The single native `parent` UUID. |
| `transition` | `status`, `lifecycle-phase`, and the corresponding phase label UUID. |
| `comment` | No snapshot change. A required `body` contains the user comment. |

A transition preserves all unrelated labels through incremental `addLabels` and `removeLabels`. A creation recovery marker is preserved during description edits. Lines beginning with the durable `CLOWDER_LINEAR_CREATION`, `CLOWDER_LINEAR_MUTATION_INTENT`, `CLOWDER_LINEAR_MUTATION_COMPLETION`, `CLOWDER_LINEAR_COMMENT`, or `CLOWDER_LINEAR_PLANNING_LOG` markers are reserved in user content and comment bodies. Ordinary environment names such as `CLOWDER_ROOT` and `CLOWDER_LINEAR_LIVE` are allowed.

Managed creation requires the configured human assignee, native priority `1` through `4`, and a Resources array. A Subfeature inherits only when the request explicitly selects the adapter's parent-based inheritance mode, never from the authenticated account. Resource writes use `save_issue` links additively, deduplicate by absolute URL, preserve unrelated links, and block a same-URL different-title conflict because the official connector does not expose a safe link update or delete. The adapter rereads the issue after adding links. A legacy snapshot may omit these metadata fields so it can be read or repaired, but a managed target cannot.

Priority decisions are versioned in the request and receipt as `priority-decision: {source, reason}`. The owning Clowder role asks for a priority in interactive work, or chooses `source: inferred` with an observable reason in autonomous work. The adapter records that decision and uses priority `3` only when an inferred create intentionally omits a value. `source: inherited` is explicit, reads the immediate native parent, and copies its active human assignee and priority. The adapter rejects an inheritance mismatch instead of silently overriding the caller. An explicit assignee edit must resolve to an active, non-guest human member of the configured team. A metadata-only edit omits unchanged assignee fields, preserving the existing assignment and creation recovery marker.

## Brief content and evidence

The `previewContent(issueId, content, expected)` seam composes the Use Linear sections `# Requirements`, `# Implementation`, `## Non-Code Changes`, and `# Documents` without replacing unrelated top-level content. Requirement checklists retain their supplied evidence state, and existing labels, summary, parent, and Resources are carried into the snapshot-bound plan. `applyContent(plan, options)` converts that plan into the ordinary verified `edit` transaction. The [`linear-content-request.schema.json`](../../schemas/linear-content-request.schema.json) contract is available through `scripts/tracker-mutate.sh --preview` for a read-only plan. An application can pass the serialized plan back in `plan` to preserve the same digest during recovery:

```sh
scripts/tracker-mutate.sh --repo /path/to/product \
  --request /external/content-request.json --preview --json
```

Commits are accepted only when the full hash resolves to a real local commit and the first line of `%B` is non-empty. A commit Resource uses that exact first line and a complete public-origin commit URL. Publication is verified conservatively through `refs/remotes/origin/*`; a local commit without that ref remains pending evidence and is not added as a Resource. Versioned documents are checked with `git ls-tree` at the referenced revision, appear as links under `Documents`, and never become native Resources. A supplied local URL, unversioned path, symlink, missing path, or non-public origin remains an explicit pending item. Direct Resource links are additive, deduplicated by URL, and conflicting titles block the plan.

Player-owned mutations require the source owner as actor. Only the Orchestrator dispatches a queued issue or updates its phase. Queued metadata and hierarchy edits accept the Orchestrator, Product Manager, or Architect. Administrative edits to `Done` require the Orchestrator. `Done` cannot transition, and player-owned issues cannot return to `To Do`.

Run writes through the provider-neutral dispatcher:

```sh
scripts/tracker-mutate.sh --repo /path/to/product \
  --request /external/request.json --receipt /external/new-receipt.json --json
```

Request and receipt files remain outside the product repository. Existing, symbolic, hard-linked, sensitive, or oversized input paths are rejected where applicable. Receipt creation is exclusive and never overwrites an existing path. Both issue and planning mutations use the [shared descriptor-anchored publisher](RECEIPT_PUBLICATION.md), with canonical ancestor identities captured before remote calls. Directory replacement or occupied leaf paths fail publication without a success receipt. Retry the identical mutation ID and digest with a safe fresh external receipt path to recover the existing durable result.

## Recovery and evidence

The SHA-256 digest covers the complete canonical request, including evidence and next action. Object key order does not change the digest. Array order remains significant. Reusing a mutation ID with different content fails, even when the new request names another issue.

Every mutation uses a durable ignored journal under `.clowder/runtime/linear-creation/` and an exclusive repository mutation lock. The runtime directory must already be Git ignored. Journal paths cannot contain symbolic links. Files are private, synchronized before external writes, and updated through a synchronized rename. Journals retain only digest, issue identity, and creation-attempt state.

Before an uncertain create call, the adapter records that creation was attempted. Creation embeds a digest-bound `CLOWDER_LINEAR_CREATION` marker in the description. A retry paginates marker search, rereads candidates, and reconciles any known issue identity. A timed-out create with no indexed candidate remains unresolved and never creates a second issue. Duplicate markers require reconciliation. Do not delete the journal to force a retry.

Intent and completion comments bind the exact request digest, sanitized snapshots, actor, reason, evidence, and next action. A comment operation also binds its body to a separate comment marker. The adapter accepts only declared source or target field values during recovery. It rejects other drift. It emits no successful receipt until the exact target is reread and exactly one matching durable intent and completion record verify.

Receipts follow [`linear-mutation-receipt.schema.json`](../../schemas/linear-mutation-receipt.schema.json). They include UUID and public identity, actor, type, scope, parent, phase, Status, reason, evidence, next action, durable record IDs, and `applied`, `recovered`, or `replayed` mode. Content appears only as SHA-256 hashes.

## Delivery scope pre-merge

`DELIVERY_SCOPE.json` is the versioned pre-merge contract for complete and explicitly authorized partial delivery. `scripts/check-delivery.sh` validates its schema, exact Feature and native-descendant coverage, current Reviewer and CI heads, and the pull-request binding. On Linear, descendant coverage is independently reread through the adapter's unfiltered native-parent projection. Ready for Merge requires `linear.user` and the manifest binding `feature.delivery-scope: DELIVERY_SCOPE.json`. Earlier gates leave the artifact for Ready for Merge.

The default mode is `complete`, with no deferred IDs. `partial` requires `approval`, the exact scope digest recorded by `record-approval.sh --approval merge --delivery-scope`, and an approved actor matching configured `approvals.merge-owner`. Historical evidence requires a digest-bound Ready for Merge receipt for the Feature and a delivery scope that includes the verified issue. The pre-merge gate checks the configured GitHub repository, merged PR head, exact published receipt comment, and integrated commit. An agent-supplied boolean or an unbound current-head field is not approval evidence.

After the GitHub merge, `scripts/reconcile-delivery.mjs` is the only postmerge entry point. It reads the bound `DELIVERY_SCOPE.json` and the trusted Feature manifest, verifies the passed Ready for Merge receipt and its unchanged published comment, confirms that GitHub reports the exact final PR head and an integrated merge commit, then rereads the complete native Linear graph before writing. It closes included leaves before parents through the Linear adapter and emits an external reconciliation receipt only after every changed issue is reread. A partial scope can close only included cards whose native children are included and already complete. An included parent with deferred native children is rejected before any write. Deferred cards and an unfinished Feature remain open.

The command requires an external merge receipt, its published GitHub comment URL and an external output receipt path:

```sh
scripts/reconcile-delivery.mjs \
  --repo /path/to/consumer \
  --scope /path/to/consumer/docs/features/TEAM-123-name/DELIVERY_SCOPE.json \
  --merge-receipt /path/to/ready-for-merge.json \
  --receipt-comment https://github.com/owner/repo/pull/123#issuecomment-456 \
  --receipt /path/to/reconciliation.json
```

The command is replayable with the same delivery identity. It accepts a previously verified issue only when its prior receipt is digest-bound, references the issue and the prior reviewed head and has a pull-request-bound receipt comment. A different PR head is therefore valid historical evidence, while an invented completion marker, stale scope, unmerged PR, missing merge commit or repository-head mismatch fails closed before a new mutation.

This is a recoverable serial transaction. MCP does not provide compare-and-swap. Exactly one Active Owner and exclusive adapter writes remain required. If a process dies leaving the lock, first confirm that process and its bridge have stopped, inspect the identity-only journal and provider records, then remove only the stale lock directory and retry the identical request. Never clear an unresolved creation journal or invent a new mutation ID to bypass ambiguity.

## Feature closure

Only the Product Manager closes a queued Feature or Chore to `Done` with phase `Complete`. A non-root card can reach `Done` only from `Reviewer`, with phase `Complete`, and only after the same verified merged-delivery proof is checked. The adapter verifies the actual GitHub PR, published receipt comment, configured repository and review policy, merge commit and local ancestry before any provider write. A root may have no descendants. Every native Subfeature and Bug must be `Done` and `Complete`, with valid type, project, team, milestone and parent relationships. Bugs cannot have decomposition children.

Closure enumerates each native `parentId` relationship with `includeArchived: true`, without project or team filters that could hide invalid descendants. It requests only `id`, `uuid`, `teamId`, `projectId`, `projectMilestone`, and `parentId`, drains every page, and independently rereads those fields for each actual child. Public and UUID parent references must bind the same verified parent identity. Identity, scope, milestone, or relationship drift, repeated cursors, duplicate identities, cycles, and invalid graph shape fail before closure writes. The traversal follows the bounded native tree, allowing direct Bugs and nested Subfeatures, with an explicit child-presence check at every Bug.

Actual cross-scope descendants are inspected only through this minimal metadata projection and rejected before full content reads. Full state/content reads remain restricted to descendants verified within the configured project and team. The adapter does not scan all workspace issues or read unrelated foreign issues. A completed archived descendant remains eligible, while an unfinished or invalid archived descendant blocks closure. Relationship mutations enumerate and validate the entire native subtree before writing, rejecting cycles, depth violations, scope drift, and milestone drift. Successful closure still requires the published GitHub evidence below and uses the existing same-ID/digest recovery path.

The transition also requires a `closure` object:

```json
{
  "receipt": "/external/ready-for-merge.json",
  "sha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "pull-request": "https://github.com/owner/repository/pull/123",
  "receipt-comment": "https://github.com/owner/repository/pull/123#issuecomment-456"
}
```

The external receipt must use the neutral `tracker-provider: linear` and `tracker-id` public identifier binding. A Jira-only receipt is rejected. The receipt retains the Ready for Merge contract: reviewed code head, final pull-request head, attestation revision, configured review policy, and passed required checks. The adapter verifies its hash and the exact unchanged JSON body published on the specified pull request before merge. GitHub must report the configured repository, merged state, matching final head, and satisfied review policy. A matching local JSON file alone is insufficient. Gate generation and publication are upstream responsibilities, with independent Tester, Reviewer, and human approval gates retained.

## Verification and prerequisites

Run the adapter and bridge contract tests together:

```sh
node --test dev/tests/linear-mcp.test.mjs dev/tests/linear-adapter.test.mjs
```

The repository validator runs both suites. Tests use stateful fake MCP calls and exercise discovery, every operation, retries, partial writes, ambiguous creates, duplicate markers, ownership, ancestry, label preservation, pagination, path safety, and published Feature closure evidence.

Production setup requires externally configured canonical team states, the dedicated phase and type label groups with their children, an existing project linked to the team, and at least one milestone. The official MCP does not expose workflow-state creation. The fresh disposable account's default states cannot run a full Clowder ownership workflow until those states exist. Disposable protocol probes use existing default states only to validate native response shapes, outside the normal adapter contract, and cancel their issues afterward.

A disposable official-MCP probe verified project and issue display IDs with separate UUIDs, project team membership, project milestone UUIDs, native label group names, comment identities, and comment pagination. Its issue was verified `Canceled`, its clearly marked project was verified `Completed`, and the temporary label group and child were retired. The completed project, milestone, canceled issue, and comment remain disposable test residue because deletion is unavailable. [`linear-native-mcp.json`](../tests/fixtures/linear-native-mcp.json) retains only sanitized adapter-consumed shapes with synthetic identifiers.
