# Developer retired metadata remediation

## STATUS

T3 Developer remediation is implemented, with independent Testing and Review pending. The baseline is Tester evidence commit `278f76524231e8910040b4126d80e9de9aba87e9`, with accepted T1/T2 implementation `319c478c71e38993354a139017c53bb63509acf4`. The implementation revision is the commit containing this record, and the Orchestrator handoff records its exact SHA. The worktree remains the assigned source repository on `feat/linear-compatibility`. Current Lifecycle Phase is `Remediation`.

## SOURCES

- [PRD](PRD.md), [Technical Design](TECHNICAL_DESIGN.md), [Test Plan](TEST_PLAN.md), [issue adapter](LINEAR_ADAPTER.md), [planning contract](LINEAR_PLANNING.md), and [MCP bridge](MCP_BRIDGE.md).
- [Independent retest and T3 finding](TESTER_RETEST.md), unchanged [retired-metadata oracle](tester-evidence/retired-metadata.mjs), and [sanitized native observations](tester-evidence/native-retest-sanitized.json).
- Product `AGENTS.md`, native Developer role, `CONTEXT.md`, `TRACKER_RULES.md`, `JIRA_RULES.md`, `UPSTREAM_SKILLS.md`, and the reviewed implementation, TDD, and diagnosis method references read during this Feature.
- The official `list_issue_labels` schema and lifecycle description in `/tmp/clowder-linear-tools.json`, inspected locally without contacting the service.

The source repository intentionally has no consumer `.clowder/project.yaml`. Tests use disposable configured consumers. Historical Tester reports and all independent oracles remain unchanged.

## OUTPUTS

Discovery requests the complete scoped catalog with groups and archived entries included. Both configured groups and every required phase/type child must have absent or null `retiredAt` and `archivedAt`. A retired or archived managed label receives a named diagnostic and blocks health, issue mutations, and planning mutations before writes. No restore or provisioning action is attempted.

Historical unrelated labels and groups remain in the UUID/name catalog so existing full snapshots and issue labels survive reads, edits, and phase transitions. New issue creation rejects newly applied inactive labels at the actual first-create boundary. Recovery search and completed same-ID/digest create replay remain valid if an unrelated label applied earlier later becomes inactive. Name ambiguity across active and historical entries remains a failure, because native issue reads return label names. Retirement does not remove an entry or free its name.

The stateful fixture distinguishes archival filtering from retirement. Retired groups and children remain listed with `includeArchived: false`. The existing opt-in charter needs no production change: it reuses configured labels, creates no label metadata, and cancels only its marked test issues. An added regression runs it twice with fresh run IDs and verifies unchanged active configured labels. Retiring a required group then blocks the next run before writes.

README, adapter contract, Technical Design, and Test Plan document these behaviors. No Jira or receipt-publication code is changed.

## EVIDENCE

The unchanged T3 oracle failed before the fix, with all four retired mandatory variants reporting `healthPassed: true`. `/tmp/clowder-remediation-t3-before.log` retains that failure. After the fix, it passes with four named errors, `healthPassed: false`, and zero writes. Primary output is `/tmp/clowder-remediation-t3-after.log` and `/tmp/clowder-remediation-t3-retired-metadata.log`.

New default regressions first failed at the approved public seams, then passed. `/tmp/clowder-remediation-t3-regression-red.log` and `/tmp/clowder-remediation-t3-new-label-red.log` retain the red runs. `/tmp/clowder-remediation-t3-focused.log` records the initial 18 passing metadata cases. The final focused metadata and health/CLI run passed 27 cases in `/tmp/clowder-remediation-t3-health-cli.log`, including 19 metadata cases, all four retired mandatory variants through health CLI and live doctor, and charter cleanup/rerun behavior.

The final complete fast Node suite passed all 112 tests, including 21 new metadata cases, in `/tmp/clowder-remediation-t3-node.log`. Affected doctor, Feature gate, and Linear Bats passed all 11 cases in `/tmp/clowder-remediation-t3-bats.log`. The unchanged five T1/T2 oracles passed again, with primary output in `/tmp/clowder-remediation-t3-native-parent.log`, `/tmp/clowder-remediation-t3-receipt-race.log`, `/tmp/clowder-remediation-t3-planning-race.log`, `/tmp/clowder-remediation-t3-gate-race.log`, and `/tmp/clowder-remediation-t3-gate-directory.log`. Node syntax checks for every changed JavaScript source/test and `git diff --check` passed. The complete scoped diff was inspected.

Diff inspection found an additional recovery edge before commit. Two public regression cases first reproduced rejection of completed create replay after unrelated label retirement/archival in `/tmp/clowder-remediation-t3-replay-red.log`. Moving new-application checks to the actual first-create boundary fixed it. All 21 final metadata tests passed in `/tmp/clowder-remediation-t3-focused-final.log`, followed by the 112-test final fast run above.

The full slow validator is intentionally not repeated for this metadata-only slice, per the bounded dispatch. Earlier full validators and the independent Jira/publication retest remain historical evidence, not newly claimed test results.

## DECISIONS

- Separate catalog identity from managed-label usability, preserving historical issue snapshots while rejecting inactive required metadata.
- Retain full-catalog name ambiguity checks, including retired/active duplicates, rather than silently choosing an active entry.
- Require active labels for new issue applications. Existing unrelated inactive labels remain unchanged through operations that preserve them.
- Keep health validation-only and the opt-in charter scoped to existing externally provisioned active metadata.
- Use the supplied autonomous local-commit authorization. Never push, amend, merge, deploy, mutate implementation tracker cards, use UI, or access `.env` files.

## ASSUMPTIONS

Official retirement semantics in the independent native evidence apply to configured groups and children. Absent/null lifecycle fields identify usable metadata, while populated fields are unusable. One Developer role owns this remediation. No other agent's edits are reverted, and no live mutation or metadata restoration occurs.

## RISKS

This slice uses deterministic fixtures and retained independent native observations. It does not claim a new live managed workflow. Exact canonical team states remain an external prerequisite, including `To Do`, Product Manager, Architect, Developer, Tester, and Reviewer. State names are not weakened. Live Jira and approved merged GitHub closure still have fixture evidence only. Existing remote transaction and filesystem publication limitations are unchanged.

## QUESTIONS

No user action or product decision blocks this code fix. Independent acceptance and the external canonical-state prerequisite remain with the Orchestrator and HITL.

## NEXT_GATE

Developer → Tester, Lifecycle Phase `Testing`, after Orchestrator acceptance of the exact committed head. Tester reruns the unchanged T3 oracle and confirms inactive prerequisites fail without writes or false readiness, historical unrelated labels remain preserved, and accepted T1/T2 behavior remains passing. Reviewer starts only after an accepted passing Tester handoff.

Tracker item ID, work type, parent, canonical Status transition, Active Owner transition, and mutation receipt are not applicable because implementation dashboard cards are explicitly excluded. No managed tracker mutation occurred. Handoff reason is T3 false readiness for retired mandatory labels, with this record, the preserved independent findings, and retained test logs as evidence.
