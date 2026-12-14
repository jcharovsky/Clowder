# ADR-001: Resolve Jira assignee eligibility through a read-only provider capability

| Field | Value |
| --- | --- |
| Status | Accepted. |
| Scope | Configured Jira assignee and batch assignment. |
| Decision owner | The product owner approved the official Jira API for the eligibility read only. |
| Related design | [Configured assignment and independent Chore](TECHNICAL_DESIGN.md). |

## Context

The installed Atlassian CLI can create, edit, assign, and reread a Jira work item with an account ID. Its help output does not expose a read-only command that resolves assignable or active users for a project. A successful assignment cannot establish that the configured account is eligible before a write, and the authenticated CLI account cannot be used as an inferred assignee.

The product contract requires Doctor to distinguish an unknown, inactive, ambiguous, unavailable, or eligible account without changing Jira state. It also requires new managed cards to fail closed when eligibility cannot be proven.

## Options considered

### Use ACLI only

This keeps one external integration and the smallest implementation. It cannot provide the required read-only eligibility proof with the installed command surface. Treating a successful write or a JQL result as proof would make Doctor and assignment safety unsound.

### Add an official Jira REST assignable-user reader

The Jira REST user search endpoint can resolve assignable accounts within a project. The reader can use the consumer's existing external authentication boundary without placing tokens in Clowder configuration or receipts. It adds a provider capability and an integration test seam, and it must fail closed when authentication or endpoint support is unavailable.

### Infer the authenticated account or accept an email/display name

This avoids a read call but creates ambiguity, leaks identity data into configuration, and can assign the wrong user. It violates the configured-human and no-inference contract.

## Decision

Implement a provider-neutral `resolveAssignee` capability. Jira uses the official REST assignable-user endpoint in read-only mode, and returns a sanitized account ID plus an eligibility receipt digest. The ACLI adapter remains responsible for create, exact-key assignment, reread, durable intent, completion, and receipts.

If the read capability is unavailable, live Jira Doctor reports `eligibility-unavailable` and blocks managed Jira writes. Fixtures may exercise assignment and recovery with explicit sanitized identities. No fallback infers eligibility from the authenticated account or from a mutation result.

## Consequences

- The Jira user reference can remain an account ID and avoid storing a display name or credential.
- Doctor can distinguish eligibility outcomes before any mutation.
- The authenticated read surface needs externally supplied authentication and a fake boundary for deterministic tests. All writes remain on ACLI.
- Existing ACLI create, assign, edit, and view operations remain the mutation path and preserve current recovery guarantees.
