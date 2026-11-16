# Independent R1 Tester acceptance

## STATUS

Pass for bounded R1 remediation on exact implementation head `09e7cc2621ab2476db517c8f2e257bc96825b556`, independently verified on 2026-11-16. No observable implementation defect remains in the selected descendant completeness, privacy, pagination, archival, and recovery cases. Requested handoff is Tester → Reviewer with Lifecycle Phase `Review`, after Orchestrator acceptance. Prior T1, T2, and T3 acceptance remains historical and unchanged.

## SOURCES

- Product `AGENTS.md`, native Tester role, `CONTEXT.md`, `TRACKER_RULES.md`, `JIRA_RULES.md`, and `UPSTREAM_SKILLS.md`.
- Approved [PRD](PRD.md), [Technical Design](TECHNICAL_DESIGN.md), [Test Plan](TEST_PLAN.md), [Linear contract](LINEAR_ADAPTER.md), [bridge contract](MCP_BRIDGE.md), and [security model](../../SECURITY_MODEL.md).
- [R1 review](REVIEW.md), unchanged [Reviewer oracle](reviewer-evidence/descendant-scope.mjs), [official contract excerpt](reviewer-evidence/descendant-tool-contract.json), [Developer evidence](R1_REMEDIATION_EVIDENCE.md), and [prior Tester acceptance](TESTER_ACCEPTANCE.md).
- Current committed R1 diff against `672721f812cf7f03e7f0595df5fc8ee1f6621a9a`, with Feature base `92ffa89b4c8108cdee113b01d013ad63b54347f4`. Developer results supplied context only. Every current result below was independently executed by Tester.

## OUTPUTS

The independently derived [public mutation oracle](tester-evidence/descendant-recovery.mjs) checks twelve scenarios, four faults at each of Feature, Subfeature, and Bug depth. The approved seam is `LinearAdapter.mutate` with synthetic external MCP and GitHub boundaries. It uses the real schemas, durable records, closure verifier, and receipt publisher.

- Foreign project and team children appear on the third relationship page, after a legitimate first page and an empty continuation page. Archived invalid children remain discoverable.
- Metadata changes from valid enumeration to foreign-team reread, and a final-page provider outage, each fail with their expected diagnostic.
- Every failure retains an open Feature, creates no success receipt, performs zero provider writes, and requests only minimal metadata for invalid descendants.
- Simulated external repair permits the identical mutation ID and digest to recover. Valid archived Subfeature/Bug controls close through published GitHub proof. Completed replay adds no writes.
- Native public and UUID parent references coexist, and unrelated foreign issues remain unread. Relationship discovery never becomes a workspace scan.

The committed [result record](tester-evidence/r1-results.json) preserves all eighteen original Reviewer outcomes, all twelve independent cases, environment versions, historical red result, and hashes of primary logs. Historical reports and original oracles were not modified.

## EVIDENCE

All current commands ran from the source repository with installed dependencies, Node `v26.7.0`, and Python `3.13.18`. Automated commands used `PATH=/opt/homebrew/opt/python@3.13/libexec/bin:$PATH`. The source product intentionally has no consumer `.clowder/project.yaml`, and tests create isolated disposable consumers.

| Current independent check | Result | Primary evidence |
| --- | --- | --- |
| `node dev/linear-compatibility/reviewer-evidence/descendant-scope.mjs`. | 18 passed, zero closed Features and zero published successes. | `/tmp/clowder-tester-r1-reviewer-oracle.json`, empty `.stderr`. |
| `node --test dev/tests/linear-*.test.mjs`. | 143 passed, zero failed or skipped, exit 0. Includes 31 focused closure tests and all 112 prior fast cases. | `/tmp/clowder-tester-r1-node.log`. |
| `bats dev/tests/doctor.bats dev/tests/check-feature.bats dev/tests/linear.bats`. | 11 passed, exit 0. | `/tmp/clowder-tester-r1-bats.log`. |
| `node dev/linear-compatibility/tester-evidence/descendant-recovery.mjs`. | 12 grouped scenarios passed, including repair and replay, exit 0. | `/tmp/clowder-tester-r1-descendant-recovery.json`, empty `.stderr`. |
| Same independent oracle with historical adapter supplied as its positional argument. | Expected exit 1, `Missing expected rejection` on the first Feature cross-project case. | `/tmp/clowder-tester-r1-red-capability.log`. |
| Official authenticated native read-only bridge probe. | Six UUID/public relationship queries and three detail reads passed. Minimal projection, public parents, empty Bug relationship, and three Canceled issues verified. | `/tmp/clowder-tester-r1-native-selector.json`. |
| New oracle syntax, retained JSON parsing, and `git diff --check`. | Passed. | Executed on the pinned implementation and assigned evidence. |

The historical adapter check extracts only `scripts/linear-adapter.mjs` from `672721f812cf7f03e7f0595df5fc8ee1f6621a9a` into a temporary directory, links its unchanged MCP/receipt dependencies, schemas, and installed modules, then supplies that adapter path to the oracle. The temporary baseline is removed afterward. It reproduces the actual hidden-child closure, not an unsupported-runtime failure. The final oracle asserts named failure diagnostics, so an unrelated harness failure cannot satisfy a negative case. Diagnosis and TDD methods were limited to establishing this red-capable regression oracle, no implementation was changed.

Fresh native checks used only the retained canceled probe graph from `/tmp/clowder-tester-retest-native-cleanup.json`, and `scripts/linear-mcp.mjs`. Queries specified native `parentId`, `includeArchived:true`, and the exact six minimal fields without project/team filters. Independent detail reads requested only identity, parent, and Status. No writes occurred and no remote residue was added. Native identities remain outside the repository. Canonical-state readiness was not reread by this Tester. The Orchestrator's separately supplied fresh read at `19:36:22Z` still lacked six required states.

Current A4, A6, and A7 behavior affected by R1 passes the selected cases. Fresh fast suites also retain the prior local contract coverage. Complete Jira/Python validators, earlier T1/T2/T3 oracles, and previous full-feature acceptance remain explicitly historical. The untouched slow suites were not repeated for this bounded R1 adapter change. UI and browser work were excluded. No live canonical workflow, live Jira, real merged GitHub closure, or PR CI result is claimed.

## DECISIONS

- Accept R1 for the bounded local implementation scope and request the R1-only Reviewer recheck.
- Preserve earlier findings, acceptance reports, and original oracles as historical evidence.
- Record native read-only representation independently, without changing external prerequisites.
- Commit only assigned Tester evidence under the supplied local autonomous Git authorization. Product code remains unchanged.

## ASSUMPTIONS

Exactly one player role was active. Git authorization was supplied as: `local scoped commits allowed at will by explicit user instruction, NEVER push/amend/merge/deploy`. No implementation dashboard cards apply. The approved adapter seam permits deterministic external fixtures. The official selector returns accessible native children regardless of their project/team, while tool or malformed-response failures must reject closure.

## RISKS

The full canonical managed live workflow remains blocked by missing external team states. Offline fixtures prove invalid cross-scope closure behavior, the live read-only graph proves selector and wire representation only. Live Jira, final PR CI, approved merged GitHub closure, independent Reviewer acceptance, and human release gates remain outstanding. MCP has no remote compare-and-swap, so the documented single-owner and adapter-only write requirements still apply.

## QUESTIONS

No implementation question blocks the bounded Reviewer recheck. External prerequisite disposition and residual-risk acceptance remain with the Orchestrator and HITL.

## NEXT_GATE

Tester → Reviewer, Lifecycle Phase `Review`, reason: R1's original eighteen cases and twelve independent adversarial/recovery scenarios pass, affected tests pass, and no observable defect remains. Reviewer rechecks R1 and the affected diff on code head `09e7cc2621ab2476db517c8f2e257bc96825b556` plus the assigned evidence-only commit. The Orchestrator accepts this handoff before dispatch.

Mutation receipt, tracker item ID, work type, parent, canonical Status, and Active Owner transition are not applicable because implementation dashboard cards were explicitly excluded. No tracker mutation was made. Evidence is the primary logs and versioned result record above. No product code edit, `.env` access, subagent delegation, UI action, push, amendment, merge, deployment, or release approval occurred.
