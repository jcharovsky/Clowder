# Linear Compatibility

| Field | Value |
| --- | --- |
| Product artifact | Clowder tracker compatibility update. |
| HITL decision maker | Repository owner. |
| Artifact status | Authorized scope, implementation prepared for independent Testing and Review. |
| Revision | 1. |
| Source requests | Conversation decisions recorded on 2026-11-14. |

## Problem and evidence

Clowder currently treats Jira and ACLI as part of its product contract. The project schema requires a `jira` configuration, onboarding accepts only a Jira project key, Feature manifests use Jira keys, health checks validate ACLI, and every deterministic mutation script calls ACLI directly. This prevents a consumer repository that uses Linear from running the same gated workflow.

The user has authorized a disposable Linear workspace for unrestricted compatibility testing. No consumer projects or existing Clowder work need migration, synchronization, or backward-compatibility treatment.

## Actors and workflows

The repository owner configures one tracker for each consumer repository. The Orchestrator and player roles then discover, validate, read, create, edit, relate, transition, comment on, and close tracker work items through the configured provider. Jira consumers continue through ACLI. Linear consumers use the authenticated official Linear MCP server.

The implementation workflow remains one active Feature at a time, with one active player role, local Feature artifacts, Git branches and worktrees, pull requests, CI evidence, and human approval gates.

## Goals and success outcomes

- A consumer repository can select Jira through ACLI or Linear through the official MCP server during onboarding.
- The same Clowder lifecycle, ownership rules, phase progression, evidence requirements, recovery behavior, and closure gates work with either provider.
- Linear uses its native project, team, issue, parent/sub-issue, status, label, relation, and comment concepts. It is not required to reproduce Jira's Stage Parent or custom Child-link hierarchy.
- Existing Jira behavior remains passing in the regression suite.
- Setup, authentication prerequisites, provider configuration, operational behavior, and troubleshooting are documented as each implementation slice lands.
- Tests cover provider-neutral contracts, offline fixtures, adapter failure and recovery paths, and disposable live Linear operations authorized by the owner.

## Observable behavior

### Provider selection and setup

1. Onboarding creates a provider-neutral configuration with exactly one active tracker integration.
2. Jira configuration requires the existing ACLI project and board contract.
3. Linear configuration requires a Linear project and exactly one configured Linear team. It records the MCP server identity and the provider-specific identifiers needed to resolve the project and team without storing credentials.
4. Doctor reports missing, unsupported, or unauthenticated provider prerequisites with actionable commands. It supports offline validation without contacting either provider.
5. Clowder never downloads ACLI, provisions Linear, or stores access material. Authentication remains an external prerequisite.

### Common work-item behavior

1. Provider-neutral Feature references can identify either a Jira key or a Linear issue identifier without assuming a Jira key pattern.
2. Both adapters support their configured search/read, create, summary and description edit, decomposition relationship replacement, lifecycle phase update, status transition, durable mutation comments, and verified receipts. Jira retains its four supported mutation operations. Linear additionally exposes an explicit user-comment operation.
3. Every write declares an idempotent mutation identifier, expected source state, target state, reason, evidence, and next action.
4. The adapter rereads the provider after each write, rejects stale or ambiguous state, and emits no success receipt until the target state and durable mutation evidence are verified.
5. Retries with the same mutation identifier and request digest are safe. Conflicting reuse, duplicate creation, invalid hierarchy, unauthorized ownership, and partial state remain failures requiring reconciliation.

### Linear mapping

1. A Linear project is the configured planning scope for the consumer repository, and all managed issues belong to its configured team.
2. Linear issues and native parent/sub-issue relationships represent the executable Feature decomposition. A project milestone represents an Epic grouping. Features are top-level issues, Subfeatures have Feature parents, and Bugs have Subfeature parents. All ancestors share project, team, and milestone.
3. The seven Clowder execution statuses remain canonical: `To Do`, `Product Manager`, `Architect`, `Developer`, `Tester`, `Reviewer`, and `Done`. Doctor validates the configured Linear workflow states and the adapter maps them to the canonical names.
4. Lifecycle Phase remains independent from execution status. Linear stores the phase in a dedicated, provider-owned label group or equivalent provider-supported field. Existing unrelated Linear labels are preserved.
5. Active Owner is derived from the five player statuses. `To Do` and `Done` remain unowned. The Orchestrator never becomes an owner.
6. Linear comments carry durable mutation intent and completion records, bound to the request digest, with the same evidence semantics as Jira.

### Documentation and testing

1. README, architecture, domain guidance, setup help, role instructions, schemas, and command help describe provider-neutral behavior and provider-specific prerequisites.
2. Every code slice updates the affected documentation in the same change set.
3. The complete regression suite passes for Jira fixtures and provider-neutral behavior.
4. A disposable Linear integration test creates, reads, edits, relates, transitions, comments on, verifies, and cleans up test issues through MCP. Test artifacts are explicitly disposable and never treated as product work.

### Acceptance outcomes

- [ ] A1: A provider-neutral project schema accepts exactly one configured provider, either Jira/ACLI or Linear/MCP, and rejects ambiguous or incomplete configurations.
- [ ] A2: Jira onboarding, doctor checks, mutation fixtures, and existing regression tests remain passing.
- [ ] A3: Linear onboarding and doctor checks validate the configured project, team, statuses, lifecycle-phase storage, MCP availability, and authentication without exposing credentials.
- [ ] A4: Provider-neutral Feature setup and gates accept both provider reference formats and preserve branch, worktree, artifact, pull-request, CI, review, and closure invariants.
- [ ] A5: Both adapters implement idempotent verified mutations and durable receipts for create, edit, relation, phase, and status operations, with durable mutation comments. Linear also supports explicit user-comment requests.
- [ ] A6: Linear-native hierarchy and status/label mapping are documented, validated against the disposable workspace, and covered by deterministic tests.
- [ ] A7: Failure, retry, stale-state, duplicate-create, partial-relation, authentication, and cleanup paths have retained test evidence.
- [ ] A8: User-facing setup and help documentation states that ACLI installation and Linear MCP authentication are separate prerequisites.

## Constraints

- One tracker provider is active per consumer repository. Cross-provider synchronization is out of scope.
- Jira remains supported through ACLI and its existing contract. Linear must not force Jira concepts onto its native model.
- Credentials, bearer tokens, OAuth artifacts, and local secret-file contents must not enter repository files, project configuration, prompts, logs, receipts, or handoffs.
- The official Linear MCP endpoint is `https://mcp.linear.app/mcp`; the implementation must use authenticated tool calls and must not invent a shell CLI substitute.
- The Orchestrator coordinates and enforces gates but never owns a tracker item.
- Exactly one player role owns a player-status item at a time. Downstream work waits for its gate.
- No live Jira target is available for this implementation. Jira integration tests use fixtures and existing mocks unless a future test target is explicitly supplied.
- Local commits are permitted. Git push, merge, deployment, and destructive production actions are excluded.

## Dependencies and assumptions

- The owner provides the authenticated Linear workspace and permits disposable test issue creation and cleanup.
- The Codex runtime can reach the configured Linear MCP server after OAuth authentication.
- Linear's current MCP tool names and response shapes are discovered during Technical Design and pinned in adapter tests rather than assumed from memory.
- The repository currently has no consumer `.clowder/project.yaml`, so configuration changes do not require migration tooling.

## Compatibility, rollout, migration, and rollback

Implement the provider-neutral contract in slices, preserving Jira fixtures after each slice. Roll out by onboarding a fresh consumer repository with either provider and running offline doctor checks before live integration tests. No existing consumer migration or synchronization is required. Rollback is a Git revert of the implementation slice, followed by rerunning the complete regression suite.

## Non-goals

- Migrating Jira work into Linear or Linear work into Jira.
- Keeping Jira and Linear synchronized.
- Installing ACLI or configuring an end-user's Linear OAuth account automatically.
- Recreating Jira's Stage Parent, custom `Child` link, board-column model, or native issue types inside Linear.
- Building a new dashboard, hosted orchestration service, or persistent tracking database.
- Changing GitHub, CI, merge, deployment, or human approval policy.

## Decisions and questions

### Resolved decisions

- Each consumer repository chooses exactly one provider.
- Linear uses its native hierarchy and a single configured team per project.
- The seven Clowder execution statuses and lifecycle phases remain part of the common contract.
- Linear lifecycle phases use a dedicated label group or equivalent provider-supported field, while unrelated labels remain untouched.
- Setup validates prerequisites and provides instructions. It does not install ACLI or provision Linear.
- The implementation includes onboarding, doctor, artifacts, mutations, retries, receipts, recovery, gates, documentation, and tests.
- No compatibility migration is needed for existing consumer repositories.

### Recorded implementation decisions

- The exact official MCP bridge and observed native shapes are documented in `MCP_BRIDGE.md` and `LINEAR_ADAPTER.md`.
- Production onboarding validates existing project, team, canonical states, and phase/type label groups without provisioning them.
- Product Manager creates or refines native milestone Epic groupings through a separate typed planning request with verified receipts and safe recovery.
- Linear manifests bind provider, public identifier, and configured project/team. They contain no Jira key or Jira-specific Feature artifact.
- Linear gate receipts bind provider and public identifier. Closure still requires independently approved, merged GitHub evidence.
- The current live account lacks canonical role states. Deterministic fixtures exercise the complete native workflow, while the live charter reports unmet prerequisites truthfully.

## Next gate

Independent Tester verification of the final local implementation and evidence, followed by independent Reviewer evaluation. Local commits are authorized. Push, merge, deployment, and production writes remain excluded.
