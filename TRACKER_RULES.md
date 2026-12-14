# Clowder Tracker Rules

Each consumer repository selects one tracker provider in `.clowder/project.yaml`: Jira through ACLI or Linear through the authenticated official MCP server. The provider is the only system used for tracker reads and writes in that repository.

Both providers expose the same execution contract. Managed items have one canonical Status, one Lifecycle Phase, one active player owner for player Statuses, durable mutation intent and completion evidence, and verified receipts. `To Do` is the unowned queue and `Done` is terminal. The Orchestrator never owns a tracker item.

Jira uses the native Stage Parent and the linked `Child` decomposition relation described in `JIRA_RULES.md`. Linear uses a configured project as the planning scope and a milestone as an Epic grouping when the project uses milestones. Features and optionally mapped Chores are native issue roots. Subfeatures can nest under a Feature, Chore, or another Subfeature within the configured depth. Bugs are leaves under the Feature, Chore, or Subfeature that owns them. Managed Linear issues carry a configured work-type label, a native priority, and an eligible human assignee. Clowder determines the active player from Status.

Tracker mutations use `scripts/tracker-mutate.sh`. Jira requests dispatch to the existing ACLI adapter. Linear requests dispatch to the MCP adapter through the Codex app-server bridge. Request and receipt paths remain outside the consumer repository. Credentials and OAuth material remain in the external client configuration.

The Linear issue adapter accepts Feature, optionally mapped Chore, Subfeature, and Bug issues. Project and milestone discovery represent Stage and Epic planning objects without fabricating issue types. Dedicated Clowder type labels preserve unrelated default Linear labels. See [`LINEAR_ADAPTER.md`](dev/linear-compatibility/LINEAR_ADAPTER.md) for exact snapshots, configurable type labels, durable recovery, read and doctor APIs, receipt fields, and published root closure evidence. Linear gate receipts bind both `tracker-provider: linear` and the public `tracker-id`.

Only Product Manager creates or refines Linear milestone Epic groupings, using `clowder-linear-planning-mutation` through the same dispatcher. These native planning objects have no issue work type, ownership Status, or Lifecycle Phase. The typed planning receipt binds project/team scope and records Epic grouping identity, actor, null execution dimensions, reason, evidence, digest, and verified durable intent/completion. See [`LINEAR_PLANNING.md`](dev/linear-compatibility/LINEAR_PLANNING.md). Onboarding validates existing service configuration. It never provisions projects, states, or labels.

## Canonical phase labels

Both providers use these exact phase labels: `Intake`, `Discovery`, `Feature-Definition`, `PRD`, `Design`, `Test-Planning`, `Ready-for-Development`, `Orchestration`, `Development`, `Developer-Verification`, `Testing`, `Review`, `Remediation`, `Ready-for-Merge`, `Production`, `Complete`, `Needs-Information`, and `Rejected`. Linear's dedicated phase group contains all of them. Jira stores exactly one in its reserved Labels field.
