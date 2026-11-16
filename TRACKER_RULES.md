# Clowder Tracker Rules

Each consumer repository selects one tracker provider in `.clowder/project.yaml`: Jira through ACLI or Linear through the authenticated official MCP server. The provider is the only system used for tracker reads and writes in that repository.

Both providers expose the same execution contract. Managed items have one canonical Status, one Lifecycle Phase, one active player owner for player Statuses, durable mutation intent and completion evidence, and verified receipts. `To Do` is the unowned queue and `Done` is terminal. The Orchestrator never owns a tracker item.

Jira uses the native Stage Parent and the linked `Child` decomposition relation described in `JIRA_RULES.md`. Linear uses a configured project as the planning scope, a milestone for an Epic grouping, and native parent/sub-issues for Feature, Subfeature, and Bug decomposition. Linear Bugs carry the configured work-type label and must be children of Subfeatures.

Tracker mutations use `scripts/tracker-mutate.sh`. Jira requests dispatch to the existing ACLI adapter. Linear requests dispatch to the MCP adapter through the Codex app-server bridge. Request and receipt paths remain outside the consumer repository. Credentials and OAuth material remain in the external client configuration.

The Linear issue adapter accepts only Feature, Subfeature, and Bug issues. Project and milestone discovery represent Stage and Epic planning objects without fabricating issue types. Dedicated Clowder type labels preserve unrelated default Linear labels. See [`LINEAR_ADAPTER.md`](dev/linear-compatibility/LINEAR_ADAPTER.md) for exact snapshots, configurable type labels, durable recovery, read and doctor APIs, receipt fields, and published Feature closure evidence. Linear gate receipts bind both `tracker-provider: linear` and the public `tracker-id`.
