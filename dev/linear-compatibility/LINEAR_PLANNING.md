# Native Linear planning mutations

A Linear project supplies the planning scope and one configured team. Its milestones group Features as Epics. Production onboarding and doctor validate existing configuration. They do not provision projects, workflow states, or label groups.

Only Product Manager creates or refines milestone Epic groupings. Submit a `clowder-linear-planning-mutation` request through `scripts/tracker-mutate.sh`. The dispatcher selects the separate planning helper, preserving the issue adapter's strict Feature/Subfeature/Bug contract. Planning objects have no issue work type, ownership Status, or Lifecycle Phase. Receipts identify the conceptual Epic grouping, configured project/team, native milestone UUID, Product Manager actor, and null execution dimensions.

## Public interfaces

`LinearPlanningAdapter({repo, config, callTool})` accepts the Linear configuration section and the same injectable official MCP boundary as `LinearAdapter`. Its public methods are `readMilestone(uuid)` and `mutate(request, {receiptPath})`. Discovery uses the issue adapter's canonical metadata validation, including project/team membership, states, and managed label groups. Configured phase/type groups and required children must be active, with absent or null `retiredAt` and `archivedAt`. Unusable managed metadata blocks planning before writes, without restoring or provisioning labels. A project with no milestone can receive its first explicit planning mutation.

```sh
node scripts/linear-adapter.mjs --repo /path/to/product --discover
node scripts/linear-planning.mjs --repo /path/to/product --read MILESTONE_UUID
scripts/tracker-mutate.sh --repo /path/to/product \
  --request /external/planning.json --receipt /external/new-receipt.json --json
```

The read result contains `id`, `project`, `team`, `name` and `description`. Remove `id` to obtain an exact snapshot. Create uses a null reference and expected snapshot. Edit requires the milestone UUID and exact expected snapshot. Project and team remain bound to configuration. The strict [request schema](../../schemas/linear-planning-request.schema.json) permits only `create` and `edit`.

```json
{
  "schema-version": 1,
  "kind": "clowder-linear-planning-mutation",
  "provider": "linear",
  "mutation-id": "accepted-epic-1",
  "operation": "create",
  "actor": "Product Manager",
  "item-reference": null,
  "expected": null,
  "target": {
    "project": "00000000-0000-4000-8000-000000000002",
    "team": "00000000-0000-4000-8000-000000000001",
    "name": "Accepted outcome group",
    "description": "Approved planning scope."
  },
  "reason": "Approved product scope.",
  "evidence": ["docs/approved-scope.md"],
  "next-action": "Define independently shippable Features."
}
```

## Verification and recovery

The helper calls `list_milestones({project})`, `get_milestone({project, query})`, and `save_milestone({project, id?, name?, description?})` with the exact official tool schemas. It validates each UUID in the configured project's milestone catalog and then rereads that UUID through the scoped detail tool. Unknown or duplicate identities, pagination the provider cannot express, and stale or partial drift fail closed.

Planning and issue mutations share the exclusive repository lock and private synchronized journal under Git-ignored `.clowder/runtime/linear-creation/`. A mutation ID is bound to the canonical full request digest across both paths. The milestone description retains a reserved `CLOWDER_LINEAR_PLANNING_LOG v1` tail with digest-bound intent and completion records. Each record binds sanitized source/target snapshots, actor, reason, evidence, and next action. Ordinary environment names such as `CLOWDER_ROOT` remain valid user content. Actual durable marker lines remain reserved.

Before an uncertain create, the journal records the attempted write. Retry scans the complete configured milestone catalog and rereads exact marker candidates. An indexed result is reconciled. An unindexed uncertain create remains unresolved and is never repeated. Duplicate markers or a marker with another digest require reconciliation. Editing preserves prior planning records and verifies the exact target before completion. A successful external [receipt](../../schemas/linear-planning-receipt.schema.json) is created exclusively after both records and the target reread verify. It retains content hashes and record hashes rather than milestone text. The [shared receipt publisher](RECEIPT_PUBLICATION.md) binds canonical ancestor identities before remote writes and publishes through a checked directory descriptor. Publication failure after completion leaves the same-ID, same-digest recovery records intact, so a safe retry emits the existing result without a second milestone or duplicate log records.

Do not remove journals to force another create. After interruption, confirm the writer and bridge have stopped, reconcile the identity-only journal with native records, remove only a confirmed stale lock, and retry the identical request with a fresh external receipt path. A second writer bypassing the dispatcher can still race a mutation, because MCP offers no compare-and-swap. The one-player and adapter-only-write rules remain required.

## Evidence and limits

The disposable read-only probe verified the actual detail shape `{id, name, description, progress, sortOrder}`. The service may omit an unset description. The typed planning contract supports name and description refinement only, and rejects date fields. Tests pin these observed shapes, strict argument names, typed request/receipt validation, exact source checks, actor and scope rejection, safe replay, partial-write recovery, ambiguous creation, duplicate markers, and shared issue/planning lock behavior. This evidence does not claim a completed production role workflow or a live GitHub closure.
