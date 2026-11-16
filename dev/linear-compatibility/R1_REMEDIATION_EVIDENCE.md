# Developer complete-descendant remediation

## STATUS

R1 Developer remediation is implemented, with independent Testing and Reviewer recheck pending. Baseline `672721f812cf7f03e7f0595df5fc8ee1f6621a9a` contains review evidence only. Reviewed implementation `9b28bdd2073a983d40ccfe21e350f1140b6ff9d7` already has independently accepted T1, T2, and T3 fixes. The implementation revision is the commit containing this record, with its exact SHA supplied in the Orchestrator handoff. Assigned branch is `feat/linear-compatibility`, and current Lifecycle Phase is `Remediation`.

## SOURCES

- [Independent Review](REVIEW.md), unchanged [18-case oracle](reviewer-evidence/descendant-scope.mjs), and [official tool contract excerpt](reviewer-evidence/descendant-tool-contract.json), read before implementation.
- [PRD](PRD.md), [Technical Design](TECHNICAL_DESIGN.md), [Test Plan](TEST_PLAN.md), [issue contract](LINEAR_ADAPTER.md), [planning contract](LINEAR_PLANNING.md), [MCP bridge](MCP_BRIDGE.md), and [Security Model](../../SECURITY_MODEL.md).
- Product instructions, native Developer role, domain/tracker/provider contracts, and reviewed upstream implementation, TDD, and diagnosis references under Clowder adaptations, read during this Feature.
- Current official inventory `/tmp/clowder-linear-tools-current.json`, and retained canceled-graph identities `/tmp/clowder-tester-retest-native-cleanup.json`.

The source product intentionally has no consumer `.clowder/project.yaml`. Tests use disposable local configured consumers. Historical Reviewer and Tester reports and independent oracles remain unchanged.

## OUTPUTS

Closure now enumerates each native parent relationship without configured project/team filters, retains `includeArchived: true`, and drains pagination. It requests only `id`, `uuid`, `teamId`, `projectId`, `projectMilestone`, and `parentId`. Each listed child receives an independent minimal metadata reread. Public/UUID parent references bind the verified parent identity, and identity, project/team, milestone, and relationship drift fail before closure writes.

Actual invalid cross-scope descendants are rejected through minimal metadata. Full state/content reads remain restricted to verified in-scope descendants. No workspace-wide scan or unrelated foreign issue read is introduced. Traversal remains Feature → Subfeature → Bug, with every Bug checked for forbidden children. A global identity set rejects duplicate/cyclic appearances, while existing pagination limits, cursor/duplicate checks, ancestry validation, type/Status/phase checks, published GitHub proof, and same-ID/digest recovery remain enforced.

Both stateful issue fixtures now honor real parent, project, team, archive, and field-selection behavior. The default closure suite covers six cross-scope failures across three depths, later pages, archived descendants, valid archived closure/replay, unrelated foreign issues, graph shape, metadata/state drift, malformed pagination, duplicate identities, and native public references. A consumed sanitized fixture records the actual official minimal projection shape.

Adapter, Technical Design, Test Plan, and Security Model document the precise scope/privacy boundary. Jira, publication, authentication, configuration, canonical states, and managed-label policies are unchanged.

## EVIDENCE

The unchanged Reviewer oracle failed before the fix, reproducing false closure and success receipt publication for hidden cross-scope descendants. Primary output is `/tmp/clowder-remediation-r1-before.log`. It passed after the fix, with every one of its 18 cases retaining an unclosed Feature and no success receipt, in `/tmp/clowder-remediation-r1-after.log`.

The public closure regressions were run red before implementation in `/tmp/clowder-remediation-r1-regression-red.log`. Final focused closure tests passed 31 cases in `/tmp/clowder-remediation-r1-focused.log`. An earlier combined adapter/closure/metadata run passed 94 cases before the final two closure cases were added, in `/tmp/clowder-remediation-r1-adapter-focused.log`.

A bounded authenticated read-only probe verified the actual official `parentId` selector with both UUID and public references on retained canceled issues `JCH-8` → `JCH-9` → `JCH-10`. Six relationship queries returned the expected minimal projection, separate UUID/public identity, public parent references, and no title/description. The Bug returned no children. Three minimal detail reads independently confirmed all issues remain Canceled and parent edges unchanged. There were no live writes. Primary identity-only evidence remains outside the repository at `/tmp/clowder-remediation-r1-native-parent-selector.json` and `.log`. Committed fixture identities are synthetic.

The complete fast Node suite passed all 143 cases in `/tmp/clowder-remediation-r1-node.log`, including all 112 accepted prior cases and the 31 new closure cases. Affected doctor, Feature gate, and Linear Bats passed all 11 cases in `/tmp/clowder-remediation-r1-bats.log`. The unchanged 18-case Reviewer oracle passed as recorded above. Node syntax checks for all four changed JavaScript source/test files, JSON parsing of the consumed native fixture, and `git diff --check` passed. The complete scoped diff was inspected. The full slow Jira/Python validator is intentionally not repeated for this bounded adapter/fixture change, per dispatch. Earlier full validators and independent acceptance remain historical evidence.

## DECISIONS

- Use the supported native relationship selector instead of broad workspace enumeration or scope filters that hide invalid descendants.
- Detect cross-scope children using minimal metadata and reject before reading their content or performing closure writes.
- Preserve the existing bounded graph, ownership, status/phase, active metadata, published closure proof, receipt publication, and recovery contracts.
- Use the supplied autonomous local-commit authorization. Never push, amend, merge, deploy, create implementation dashboard cards, use UI, or access `.env` files.

## ASSUMPTIONS

The official native selector includes every accessible child independently of project/team assignment. Access or malformed-response failures remain failures, never evidence of an empty relationship. Exactly one Developer role owns this bounded fix. No other agent's edits are reverted. The only live operations are the explicitly authorized read-only native-selector confirmation.

## RISKS

The probe validates native relationship and projection representation, not a full canonical managed workflow. Exact `To Do` and five role states remain missing from the available team. No state names are weakened. Live Jira, final-head CI, an approved merged GitHub target, and live closure remain external prerequisites. MCP still provides no remote compare-and-swap, so concurrent changes by a writer bypassing the single-owner/adapter rules remain an existing transaction limitation.

## QUESTIONS

No user action or product decision blocks this fix. Independent acceptance and external prerequisite disposition remain with the Orchestrator, Tester, Reviewer, and HITL.

## NEXT_GATE

Developer → Tester, Lifecycle Phase `Testing`, after Orchestrator acceptance of the exact committed head. Tester independently reruns the unchanged Reviewer oracle and affected closure, pagination, archive, scope/privacy, recovery, and prior-fix regressions. Reviewer rechecks R1 and its affected diff only after the accepted passing Tester handoff.

Tracker item ID, work type, parent, Active Owner, canonical Status transition, and mutation receipt are not applicable because implementation dashboard tracking is explicitly excluded. No managed tracker mutation occurred. Handoff reason is R1 false terminal completion caused by hidden native descendants, with this record and retained primary logs as evidence. No Testing, Review, PR, or release gate is self-approved.
