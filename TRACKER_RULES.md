# Clowder Tracker Rules

Each consumer repository selects one tracker provider in `.clowder/project.yaml`: Jira through ACLI or Linear through the authenticated official MCP server. The provider is the only system used for tracker reads and writes in that repository.

Both providers expose the same execution contract. Managed items have one canonical Status, one Lifecycle Phase, one active player owner for player Statuses, durable mutation intent and completion evidence, and verified receipts. `To Do` is the unowned queue and `Done` is terminal. The Orchestrator never owns a tracker item.

Jira uses the native Stage Parent and the linked `Child` decomposition relation described in `JIRA_RULES.md`. Linear uses a configured project as the planning scope and a milestone as an Epic grouping when the project uses milestones. Features and optionally mapped Chores are native issue roots. Subfeatures can nest under a Feature, Chore, or another Subfeature within the configured depth. Bugs are leaves under the Feature, Chore, or Subfeature that owns them. Managed Linear issues carry a configured work-type label, a native priority, and an eligible human assignee. Clowder determines the active player from Status.

Tracker mutations use `scripts/tracker-mutate.sh`. Jira requests dispatch to the existing ACLI adapter. Linear requests dispatch to the MCP adapter through the Codex app-server bridge. Request and receipt paths remain outside the consumer repository. Credentials and OAuth material remain in the external client configuration.

The Linear issue adapter accepts Feature, optionally mapped Chore, Subfeature, and Bug issues. Project and milestone discovery represent Stage and Epic planning objects without fabricating issue types. Dedicated Clowder type labels preserve unrelated default Linear labels. Linear gate receipts bind both `tracker-provider: linear` and the public `tracker-id`.

Only Product Manager creates or refines Linear milestone Epic groupings, using `clowder-linear-planning-mutation` through the same dispatcher. These native planning objects have no issue work type, ownership Status, or Lifecycle Phase. The typed planning receipt binds project/team scope and records Epic grouping identity, actor, null execution dimensions, reason, evidence, digest, and verified durable intent/completion. Onboarding validates existing service configuration. It never provisions projects, states, or labels.

## Canonical phase labels

Both providers use these exact phase labels: `Intake`, `Discovery`, `Feature-Definition`, `PRD`, `Design`, `Test-Planning`, `Ready-for-Development`, `Orchestration`, `Development`, `Developer-Verification`, `Testing`, `Review`, `Remediation`, `Ready-for-Merge`, `Production`, `Complete`, `Needs-Information`, and `Rejected`. Linear's dedicated phase group contains all of them. Jira stores exactly one in its reserved Labels field.

## Linear issue adapter contract

The Linear adapter (`scripts/linear-adapter.mjs`) calls the externally authenticated official MCP server through `scripts/linear-mcp.mjs` without reading `.env`, storing credentials, or provisioning states, projects, or labels. Discovery validates the configured project, team, active non-guest human `linear.user`, milestones, all 7 canonical Statuses, and active (non-retired, non-archived) phase and type label groups (`Clowder Feature`, `Clowder Subfeature`, `Clowder Bug`, and optional `Clowder Chore`). Historical configurations without `user` or `Chore` remain readable, while missing `user` blocks new managed writes.

Mutation requests follow `schemas/linear-mutation-request.schema.json` and bind a stable `mutation-id`, `actor`, `reason`, `evidence`, `next-action`, and exact UUID snapshots:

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

Allowed per-operation changes: `edit` (`summary`, `description`, `assignee`, `priority`, additive `resources`), `relationship` (single native `parent` UUID), `transition` (`status`, `lifecycle-phase`, phase label UUID), and `comment` (`body` only). Reserved marker lines (`CLOWDER_LINEAR_CREATION`, `CLOWDER_LINEAR_MUTATION_INTENT`, `CLOWDER_LINEAR_MUTATION_COMPLETION`, `CLOWDER_LINEAR_COMMENT`, `CLOWDER_LINEAR_PLANNING_LOG`) are forbidden in user content. Durable journals live under Git-ignored `.clowder/runtime/linear-creation/` with an exclusive lock; receipts follow `schemas/linear-mutation-receipt.schema.json` and publish externally via `scripts/receipt-publication.py`.

Pre-merge delivery scope (`DELIVERY_SCOPE.json`) is validated by `scripts/check-delivery.sh`. Post-merge closure runs through `scripts/reconcile-delivery.mjs`, which verifies the merged PR, published Ready for Merge receipt comment, and unfiltered native descendant graph before closing included leaves and parents. Product Manager closes a completed root `Feature` or `Chore` directly from `To Do` to `Done` (`Complete`) only after all native descendants are `Done` and `Complete` and merged-delivery evidence verifies.

## Linear planning mutations

`scripts/linear-planning.mjs` handles `clowder-linear-planning-mutation` (`schemas/linear-planning-request.schema.json`) for Product Manager `create` and `edit` operations on native project milestones (`name` and `description` only). It shares the exclusive repository lock, ignored journal, and external receipt publisher (`schemas/linear-planning-receipt.schema.json`), recording digest-bound intent and completion entries in a reserved `CLOWDER_LINEAR_PLANNING_LOG v1` tail.

## Batch assignee preview and apply

`scripts/assignment-batch.mjs` provides provider-neutral `preview` and `apply` commands for reassigning existing managed Jira and Linear cards (including `Done` cards) to the configured `jira.user` or `linear.user`. Plans (`schemas/assignment-plan.schema.json`), optional legacy allowlists, per-card receipts, and batch summaries remain outside the consumer repository. Preview performs zero writes and requires positive consumer provenance or an explicit allowlist entry with reason and evidence. Apply rereads every `already-matched` and `change` card immediately before writing, rejects snapshot or provenance drift, preserves Status, Lifecycle Phase, content, labels, hierarchy, and Resources, and reports `replayed` only when a verified durable receipt matches the exact `mutation-id`, `plan-digest`, card identifier, and target assignee.
