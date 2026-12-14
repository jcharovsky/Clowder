# Technical Design

| Field | Value |
| --- | --- |
| Scope | One selected Jira/ACLI or official Linear/MCP provider per consumer. |
| Authority | User decisions recorded on 2026-11-14 and 2026-11-15. |
| Artifact status | Implemented contract, independent Testing and Review pending. |
| PRD revision | 1. |

## Native model and boundaries

A consumer selects exactly one provider and contains only its provider configuration section. Jira retains its working ACLI contract, native Stage Parent, and linked Child decomposition. There are no existing consumers requiring migration or cross-provider synchronization.

Linear uses an existing project as the planning scope and one configured team. A project milestone is the native Epic grouping. Features and configured Chores are top-level issues in that project and milestone. Subfeatures may nest under Features, Chores, or other Subfeatures up to `hierarchy.max-depth`, and Bugs are leaves under their owning root or Subfeature. All ancestors share the configured team, project, and milestone when a milestone is present. Stage and Epic are not fabricated issue types.

Every executable issue has one canonical Status and exactly one canonical Lifecycle Phase. The statuses are `To Do`, `Product Manager`, `Architect`, `Developer`, `Tester`, `Reviewer`, and `Done`. The five player states imply exactly one Active Owner. `To Do` is the unowned queue and `Done` is terminal. Default Linear `Todo` does not satisfy `To Do`.

Linear phase labels belong to a dedicated phase group. A distinct type group contains the three baseline managed type labels, defaulting to `Clowder Feature`, `Clowder Subfeature`, and `Clowder Bug`. An optional `Chore` entry enables the independent root, and the complete map selects unique native names or UUIDs. The adapter preserves unrelated labels, including default `Feature` and `Bug`. Native planning objects have no issue ownership Status or Lifecycle Phase. Managed label prerequisites require both groups and all configured children to be active, with absent or null `retiredAt` and `archivedAt`. Discovery retains the complete catalog for unrelated historical issue labels and rejects ambiguous active/historical names. A retired label remains discoverable even when archived entries are excluded. Health and both mutation paths validate this before writes, without automatic restore or provisioning.

## Configuration, onboarding, and health

The project schema requires `tracker.provider` and exactly one corresponding provider section. Linear requires `project`, `team`, `integration: mcp`, `mcp-server: linear`, `mcp-endpoint: https://mcp.linear.app/mcp`, phase/type groups, and the seven exact required statuses. Optional `status-ids` is a complete canonical-to-UUID cache verified against live metadata. No credentials are stored.

Onboarding copies the selected provider template, preserves existing files, and ensures `.clowder/runtime/` is ignored. It configures the existing local pre-push guard. It never provisions projects, states, or label groups. Those are external service prerequisites. Product Manager creates or refines native milestone groupings explicitly through the separate typed planning mutation path.

Doctor validates schemas and local readiness. Offline mode skips remote metadata/authentication and clearly reports this limitation. Live Linear health checks the enabled official streamable-HTTP server through `codex mcp get linear --json`, retaining only endpoint validation. It then calls the public adapter discovery API to verify authenticated team/project membership, milestones, exact canonical states, and both label groups. Missing metadata, authentication, endpoint drift, and unsupported experimental protocol produce actionable failures. Linear never requires or calls ACLI.

## Modules and public seams

- `tracker-mutate.sh` validates the sole selected provider and dispatches writes through its adapter.
- `jira-mutate.sh` preserves Jira behavior and guards its legacy entry point against Linear ACLI calls.
- `linear-mcp.mjs` owns deterministic short-lived Codex app-server calls to the authenticated official server. Its exact protocol and limits are recorded in [MCP_BRIDGE.md](MCP_BRIDGE.md).
- `LinearAdapter({repo, config, callTool})` owns metadata discovery, normalized issue reads/search, ancestry, strict issue mutations, idempotence, and closure. Its exact public contracts are recorded in [LINEAR_ADAPTER.md](LINEAR_ADAPTER.md).
- `LinearPlanningAdapter({repo, config, callTool})` owns Product Manager milestone create/edit transactions. Its typed public contract is recorded in [LINEAR_PLANNING.md](LINEAR_PLANNING.md).
- `linear-write.mjs` reads a safe external request and selects the strict issue, content, or planning contract by request kind. Content preview is read-only, and content application can consume a serialized snapshot-bound plan for recovery.
- `linear-health.mjs` validates endpoint and read-only metadata through the same public adapter.
- Feature setup, recovery, gates, and PR preparation consume provider-qualified identities and native scope bindings.

`config` is the selected Linear section. `callTool(request, options)` is the injectable external boundary. The bridge returns raw MCP result content. Provider parsing remains inside adapters. Exact response shapes come from the disposable authenticated probe and sanitized fixture `dev/tests/fixtures/linear-native-mcp.json`, rather than guessed aliases. Normalized issue `id` is a UUID and `identifier` is the public display ID. The observed native issue parent reference can be a public identifier. Each parent reference is resolved through the verified issue identity before UUID normalization, with the same scope, type, milestone, cycle, and maximum ancestry checks.

## Transaction, evidence, and recovery

Strict operation-specific schemas define Linear issue `create`, `edit`, `relationship`, `transition`, and `comment` requests. The content request schema provides read-only preview and snapshot-bound application of the brief card sections. Jira retains its existing `create`, `edit`, `relationship`, and `transition` operations with durable mutation comments. Typed planning schemas permit only PM milestone `create` and `edit`. Requests bind stable mutation ID, actor, expected snapshot, exact target snapshot, reason, evidence, and next action. The full canonical request supplies the SHA-256 digest.

Issue mutations record durable intent/completion comments. Milestone planning mutations preserve a reserved description log with digest-bound intent/completion records. User content may mention ordinary environment names. Durable marker lines are reserved. Receipts retain content hashes, identities, scope, authority, reason, evidence, record IDs or hashes, and result mode.

Both Linear paths share safe external request/receipt handling, a private synchronized journal under ignored `.clowder/runtime/linear-creation/`, and one exclusive repository mutation lock. Journals contain only digest, identity, and create-attempt state. An uncertain create is recorded before the external call. Retries search exact digest-bound markers and reread candidates. An indexed result reconciles, an unindexed uncertain create remains unresolved, and duplicates require reconciliation. The same mutation ID with changed content is rejected across issue and planning requests.

No successful receipt is emitted until exact target state and durable completion evidence verify. Receipts are created exclusively outside the consumer repository through the shared [descriptor-anchored publisher](RECEIPT_PUBLICATION.md). Python 3.11+ with POSIX `dir_fd`, no-follow directory opens, and hard-link support is a checked production prerequisite for both providers. The publisher snapshots canonical ancestor device/inode identities before work, reopens them without following symlinks, exclusively links through the verified parent descriptor, and verifies the final regular file and unchanged ancestry before reporting success. All Jira mutation publishers and the provider-neutral Ready for Merge gate use the same implementation. Symbolic links, unsafe paths, overwrite, malformed metadata, stale state, wrong actor/scope, and unexpected partial drift fail closed. These are recoverable serial transactions. MCP and ACLI do not provide compare-and-swap. Single Active Owner and adapter-only writes remain required concurrency controls.

## Feature identity and gates

Feature manifests identify `tracker-provider`, root `work-type` (`Feature` by default or `Chore`), and public `tracker-id`. Linear also binds configured project/team through `tracker-scope`, and contains no `jira-key`. Setup accepts an optional `linear:` or `jira:` qualifier and rejects cross-provider references. Linear setup, including dry-run, rereads the issue and validates the requested top-level Feature or Chore type and full native scope. It creates `TRACKER_FEATURE.md`. Jira retains `JIRA_FEATURE.md` and its legacy key field.

Recovery is read-only and validates provider/identity/scope before reporting preservation-first actions. Gates validate manifests, current branch/worktree, native issue scope, approved artifacts, code/evidence heads, required CI, review policy, and human approvals. PR preparation renders neutral Tracker Feature wording.

Ready for Merge receipts carry `tracker-provider` and public `tracker-id`. Jira also emits its compatibility `jira-feature` binding. The receipt schema retains legacy Jira-only receipts for Jira. Linear closure rejects Jira-only bindings and enumerates every native parent relationship without project/team narrowing, with archived children included. Paginated discovery and an independent reread use only issue identity, parent, project/team, and milestone metadata. Actual foreign-scope descendants are rejected before their content is read. Full state/content reads apply only to validated in-scope descendants, and unrelated workspace issues are never enumerated. The bounded Feature → Subfeature → Bug traversal rejects duplicate identities, cycles, relationship/scope drift, unfinished children, and any Bug child. Closure then verifies receipt hash, exact published GitHub comment, matching merged PR head, review policy, required checks, and publication before merge. Independent Testing, Review, and HITL gates remain unchanged.

## Verification and operational limits

Tests run at CLI, schema, public adapter, and process boundaries. The stateful provider fixture preserves observed native shapes and drives doctor, setup, recovery, gates, receipts, planning, and a disposable native charter through the reviewed bridge. Jira uses existing fixtures because no live Jira target is available. The full validator includes syntax, ShellCheck, TOML/JSON/YAML, Node contract/integration tests, Bats, and portable Jira regressions.

The opt-in live charter requires an onboarded explicitly disposable project, external evidence directory, official authenticated MCP, exact canonical states, dedicated label groups, and a Canceled cleanup state. It exercises planning, hierarchy, all five player handoffs, comments, parent replacement, and verified cancellation cleanup. Live Feature closure requires a merged approved PR and is verified separately with deterministic GitHub fixtures in this local-only work scope.

The authenticated account currently lacks the seven canonical states. Its default states permit protocol-shape discovery, but a full canonical live workflow remains blocked on external manual configuration. The disposable probe project is Completed, its issue is Canceled, and probe groups are retired. The project, milestone, issue, and comment remain residue because deletion is not exposed. No production setup is invented to bypass this prerequisite. Content evidence remains conservative: commits require a real local Git object, the exact first message line, a public origin, and an origin remote-tracking ref before becoming Resources. Versioned documents are rendered in `Documents`; local or unverified URLs remain explicit pending evidence. No UI work, push, merge, or deployment is part of this implementation.

Rollback is a scoped Git revert followed by the Jira and neutral regression gates. It does not mutate remote tracker data. The experimental app-server protocol requires fresh bridge and authenticated smoke verification after Codex upgrades.
