# Developer remediation evidence

## STATUS

Developer remediation of independent findings T1 and T2 is implemented. Independent Testing and Review remain required. The implementation revision is the commit containing this record, based on Tester evidence commit `64c5623238fc4611e011a73594cf2f00284a4e3a` and implementation `982a27d6d7fa349e27a7efceba34c93f6a2663bf`. The Orchestrator handoff records the resulting exact commit SHA.

## SOURCES

- [Approved PRD](PRD.md), [Technical Design](TECHNICAL_DESIGN.md), and [Test Plan](TEST_PLAN.md).
- [Independent historical Tester evidence](TESTER_EVIDENCE.md) and all five unchanged [defect oracles](tester-evidence/).
- [Bridge contract](MCP_BRIDGE.md), [issue adapter](LINEAR_ADAPTER.md), and [planning contract](LINEAR_PLANNING.md).
- [Product instructions](../../AGENTS.md), [Developer role](../../.codex/agents/developer.toml), [context](../../CONTEXT.md), [tracker contract](../../TRACKER_RULES.md), [Jira contract](../../JIRA_RULES.md), and [upstream adaptations](../../UPSTREAM_SKILLS.md).
- Reviewed bundled `implement`, `tdd`, and `diagnosing-bugs` method references, applied only under the Clowder adaptations and assigned Git mode.

The source product intentionally has no consumer `.clowder/project.yaml`. Tests use disposable configured consumers. The assigned worktree is the source repository on `feat/linear-compatibility`.

## OUTPUTS

T1 resolves native UUID or public parent references through the returned issue identity. The normalized parent remains a UUID. Resolution preserves project/team/milestone/type checks, a three-issue ancestry bound, and UUID-based cycle detection. Stateful `get_issue` fixtures now render the observed public parent identifier. Standard regressions exercise child operations, two-level ancestry, descendant closure, UUID wire compatibility, resolution drift, wrong scope, and cycles.

T2 replaces every affected receipt publisher with [the shared descriptor-anchored publisher](RECEIPT_PUBLICATION.md). This covers Linear issue and milestone receipts, all four Jira mutation publishers, and provider-neutral Ready for Merge. Canonical ancestor identities are captured before external writes or configured quality commands. Publication uses no-follow directory traversal, exclusive descriptor-relative hard linking, inode/type verification, synchronization, and final ancestry checks. Occupied file, directory, and symlink leaves are rejected without alteration. Ready for Merge publication failure produces a nonzero exit, `ok: false`, and a null receipt.

Installer, doctor, and the full validator check the production Python 3.11+ POSIX capabilities. Unsupported runtimes fail closed without a pathname fallback. Affected contracts, README, Jira rules, and Test Plan are updated alongside implementation. Tester historical findings and their independent oracles remain unchanged.

## EVIDENCE

All five independent oracles were run unmodified before the fix. Each exited nonzero with the expected reported symptom. Logs are `/tmp/clowder-remediation-before-native-parent.log`, `/tmp/clowder-remediation-before-receipt-race.log`, `/tmp/clowder-remediation-before-planning-race.log`, `/tmp/clowder-remediation-before-gate-race.log`, and `/tmp/clowder-remediation-before-gate-directory.log`.

All five were rerun unmodified after the fix and passed. Their corresponding `/tmp/clowder-remediation-after-*.log` files retain the primary output. Native-parent reports the expected UUID and no error. Issue, planning, and gate replacement races report an error with `wroteInside: false`. Gate-directory reports `reportedPass: false` while preserving the competing directory.

Focused evidence includes:

- `/tmp/clowder-remediation-adapter-planning.log`: 50 adapter and planning tests passed.
- `/tmp/clowder-remediation-publication-tests.log`: shared publication, issue/planning recovery, and both gate regressions passed before the final additional alias/identity test.
- `/tmp/clowder-remediation-jira-focused.log`: preserved Jira transition suite passed with a new durable-completion publication race and same-ID recovery regression.
- `/tmp/clowder-remediation-doctor-tests.log`: 3 Bats cases passed, including unsupported runtime rejection by doctor and installer.

The default suite includes issue/planning failed-publication creation retries with the identical mutation ID and digest. It verifies replay without additional provider writes, issues, milestones, or durable records. Changed digests remain rejected. The Jira race retry verifies exactly one transition and exactly two durable comments. Default gate tests run the unchanged independent oracles and separately assert consistent failure JSON.

Full configured validation is recorded in `/tmp/clowder-remediation-full-validation.log`. The command uses `PATH=/opt/homebrew/opt/python@3.13/libexec/bin:$PATH dev/scripts/validate.sh`. The full run exited 0 with 91 passing Node tests, 24 passing Bats cases, 2 expected live opt-in skips, both Jira mutation suites, portable script tests, and `Clowder validation passed.` Shell syntax, ShellCheck, TOML/JSON/YAML, schema, and runtime capability checks passed. A final four-test publication delta run in `/tmp/clowder-remediation-publication-delta.log` also passed after adding the visible-inode single-link check. The portable run exercised the preserved actionable gate containment diagnostic. `git diff --check` passed and the complete scoped diff was inspected.

## DECISIONS

- Preserve UUID-only request and receipt snapshots, resolving native public parent references rather than weakening schemas or guessing conversions.
- Share one stdlib-only Python publisher across both providers and gate receipts, with a checked POSIX prerequisite instead of an unsafe fallback.
- Keep failed local publication separate from remote completion, retaining the existing same-ID/digest recovery behavior and no-duplicate guarantees.
- Use the supplied local-commit authorization. Do not push, amend, merge, deploy, create implementation tracker cards, perform live mutations, or use UI routes.

## ASSUMPTIONS

The existing public adapter and CLI seams remain approved for regression tests. The Orchestrator supplied repeated user authorization for autonomous local commits. One Developer role owns this bounded remediation. No other agent's changes are reverted. No `.env` file was accessed directly or indirectly.

## RISKS

The publisher protects against replaced ancestors and occupied leaves, and verifies the intended regular receipt before success. It cannot lock the filesystem namespace against another process with the same user's rename/unlink authority, or guarantee that a receipt remains in place after return. Detected drift fails publication and removes only the helper's identifiable output. Full filesystem guarantees and limitations are documented in [Receipt publication](RECEIPT_PUBLICATION.md).

MCP and ACLI still lack remote compare-and-swap. Remote completion can precede local publication failure, so single Active Owner, adapter-only writes, durable records, and identical-request recovery remain necessary. The destination filesystem must support hard links and directory synchronization.

Full live canonical workflow remains blocked by missing exact team states. No state mapping is weakened. Tester must independently recheck the actual native two-level graph. Live Jira and approved merged GitHub closure remain external prerequisites, with fixture evidence only in this slice.

## QUESTIONS

No product question or user action blocks the bounded fixes. Independent acceptance and any external prerequisite disposition belong to the Orchestrator, Tester, Reviewer, and HITL.

## NEXT_GATE

Developer → Tester, Lifecycle Phase `Testing`, after the Orchestrator accepts this handoff. Independently rerun the five original oracles at the new exact code head, affected regression gates, and native public-parent Feature → Subfeature → Bug reads. Reviewer begins only after a passing accepted Tester handoff. This record is not testing approval or self-review approval.

Tracker item ID, work type, parent, canonical Status, Active Owner transition, and mutation receipt are not applicable because implementation dashboard cards are explicitly excluded. No tracker state mutation occurred. Handoff reason is remediation of the reproduced T1 native hierarchy failure and T2 publication safety failure. Primary evidence is this record, the unchanged Tester findings/oracles, and the retained command logs.
