# Independent Tester acceptance

## STATUS

Pass for the authorized local implementation scope on exact code head `9b28bdd2073a983d40ccfe21e350f1140b6ff9d7`, verified on 2026-11-16. T1, T2, and T3 are resolved by independent retesting. No remaining material implementation defect was observed. Hand off Tester → Reviewer with Lifecycle Phase `Review` after Orchestrator acceptance.

This does not claim a completed canonical live workflow, live Jira verification, an approved merged GitHub closure, CI acceptance, or human release approval. The Test Plan permits documenting a concrete external live limitation, and the latest authenticated prerequisite read still reports missing canonical team states.

## SOURCES

- [PRD](PRD.md), [Technical Design](TECHNICAL_DESIGN.md), [Test Plan](TEST_PLAN.md), [issue adapter](LINEAR_ADAPTER.md), [planning](LINEAR_PLANNING.md), [bridge](MCP_BRIDGE.md), and [receipt publication](RECEIPT_PUBLICATION.md) contracts.
- Product `AGENTS.md`, `CONTEXT.md`, `TRACKER_RULES.md`, `JIRA_RULES.md`, native Tester role, and the local `verify-feature` and `diagnosing-bugs` skills.
- [Historical Tester findings](TESTER_EVIDENCE.md), [remediation retest](TESTER_RETEST.md), [Developer T3 evidence](T3_REMEDIATION_EVIDENCE.md), and the prior Developer evidence records. Developer reports provided context only, all results described as independent were executed by Tester.
- Exact current code and diff against previously tested implementation. Historical reports and all six original oracles were verified unchanged before adding this final evidence.

## OUTPUTS

T3's unchanged public-health oracle now reports `healthPassed:false`, a named retired-label diagnostic, and zero writes for the configured phase group, type group, required phase child, and required type child. The current suite also checks archival and absent/null active fields, both issue/planning mutation paths, historical labels, ambiguous names, new-application rejection, and completed create replay.

An additional independently derived [metadata acceptance oracle](tester-evidence/metadata-acceptance.mjs) verifies public CLI and recovery outcomes rather than duplicating the discovery implementation:

- CLI issue read preserves an archived unrelated label's identity.
- CLI health rejects a retired required child before provider writes.
- The native charter rejects an archived managed group before provider writes or evidence-directory creation.
- A first create cannot apply an inactive unrelated label. Restoring the metadata permits an identical-request retry, and later archival permits completed-create replay with no new writes.
- Editing metadata preserves the unrelated historical label.
- Active and historical same-name managed labels fail closed.

Run it from the source repository root with installed dependencies and Python 3.11+:

```sh
node dev/linear-compatibility/tester-evidence/metadata-acceptance.mjs
```

All six historical defect oracles were run unchanged and passed:

```sh
node dev/linear-compatibility/tester-evidence/native-parent.mjs
node dev/linear-compatibility/tester-evidence/receipt-race.mjs
node dev/linear-compatibility/tester-evidence/planning-race.mjs
node dev/linear-compatibility/tester-evidence/gate-race.mjs
node dev/linear-compatibility/tester-evidence/gate-directory.mjs
node dev/linear-compatibility/tester-evidence/retired-metadata.mjs
```

The additional [publication boundary oracle](tester-evidence/publication-boundaries.py) was rerun successfully. It checks ancestor replacement after linking, competing leaf replacement, extra hard links, and a valid stable external symbolic alias. The first three fail safely, and the valid path produces the intended private regular single-link receipt.

## EVIDENCE

| Independent check at the accepted head | Result | Primary evidence |
| --- | --- | --- |
| `PATH=/opt/homebrew/opt/python@3.13/libexec/bin:$PATH node --test dev/tests/linear-*.test.mjs`. | 112 passed, 0 failed, 0 skipped, exit 0. | `/tmp/clowder-tester-final-node.log`. |
| Six unchanged historical oracles. | Six passed, all exit 0. | `/tmp/clowder-tester-final-oracles.json` and its six per-oracle log paths. |
| Independently derived CLI/read/charter/recovery metadata oracle. | Six grouped cases passed. | `/tmp/clowder-tester-final-label-contract.log`. |
| `bats dev/tests/doctor.bats dev/tests/check-feature.bats dev/tests/linear.bats`. | 11 passed, exit 0. | `/tmp/clowder-tester-final-bats.log`. |
| Independent actual hard-link boundary oracle. | Four passed. | `/tmp/clowder-tester-final-publication-boundaries.log`. |
| Changed production JavaScript syntax and `git diff --check`. | Passed. | Executed against the exact pinned implementation. |
| Fresh authenticated official MCP state discovery. | Read succeeded, full canonical workflow blocked, zero writes. | `/tmp/clowder-tester-final-live-prerequisites.json`, checked at `2026-11-16T15:13:29.738Z`. |

The earlier independent full validator passed on implementation `982a27d`, with 84 Node tests, 23 Bats passes, two expected live skips, both Jira mutation suites, and portable scripts. The T1/T2 retest independently passed 91 current Node tests, both affected Jira suites, and 11 affected Bats checks on `319c478`. T3 changes no Jira or receipt-publication implementation. The full slow validator was therefore not repeated for this bounded metadata slice. These earlier results remain explicitly historical, the current 112-test and affected-check results above are independently executed evidence on the accepted head.

### Acceptance traceability

| Outcome | Tester disposition |
| --- | --- |
| A1, exclusive provider configuration. | Pass, current schema, onboarding, and provider mismatch fixtures. |
| A2, preserved Jira behavior. | Pass within fixture scope, full historical baseline plus independent affected Jira retest, unchanged Jira code in T3. |
| A3, Linear health and authentication. | Pass for implemented validation, including retired/archived required metadata rejection and separate authentication. Actual managed live service readiness remains externally blocked. |
| A4, provider-neutral Feature setup and gates. | Pass in current CLI integration and original publication race oracles. Live PR and CI are not supplied. |
| A5, verified idempotent mutations and receipts. | Pass in current contracts, identity, hierarchy, publication, same-ID recovery, and historical-label replay cases. |
| A6, native hierarchy and label mapping. | Pass for actual raw two-level native capability and current adapter fixtures. Full canonical managed workflow remains externally blocked. |
| A7, failure, security, retry, and cleanup. | Pass in current protocol, adapter, metadata, publication, recovery, and retained disposable cleanup evidence. |
| A8, prerequisite documentation. | README and contracts distinguish external ACLI and official MCP authentication and active managed metadata. Final documentation and standards acceptance belongs to Reviewer. |

### Live evidence and external prerequisites

The preceding independent probe actually verified Feature → Subfeature → Bug nesting, public parent references resolving to the correct UUIDs, nonempty issue labels, and native child-label group-name representation. It created only disposable `JCH-8`, `JCH-9`, and `JCH-10`. All were reread Canceled, group and child carried verified retirement timestamps, and the pre-existing disposable project remained Completed. No new remote writes were needed for this final metadata retest. The primary identity-only record remains `/tmp/clowder-tester-retest-native-cleanup.json`, with supplemental read-only proof at `/tmp/clowder-tester-retest-native-postcheck.log` and `/tmp/clowder-tester-retest-label-retirement-shape.json`.

Fresh official state discovery still returned `Done`, `Canceled`, `Backlog`, `In Progress`, `Duplicate`, and `Todo`. Exact `To Do`, Product Manager, Architect, Developer, Tester, and Reviewer were absent. The full managed live charter cannot proceed until the external team configuration supplies all seven exact states and valid active managed labels. No default state was treated as canonical, no production metadata was provisioned, and no UI route was used. This report makes no fresh claim about whether a newer official tool inventory supports state creation.

## DECISIONS

- Accept all three reproduced implementation fixes on the exact pinned head.
- Preserve historical failed reports and original oracles unchanged.
- Hand passing local work to Reviewer with Lifecycle Phase `Review` after Orchestrator acceptance.
- Keep external service prerequisites separate from local implementation acceptance and retain their concrete evidence.
- Do not create implementation dashboard cards or change product code.

## ASSUMPTIONS

The supplied Git mode permits local evidence commits. Push, amendment, merge, deployment, UI, product code edits, `.env` access, and sub-agent work remain excluded. The source repository intentionally has no consumer configuration. Deterministic CLI tests use separate disposable consumers and the fixture executable selected through their temporary PATH.

## RISKS

The full canonical managed live role workflow has not run, because the fresh external team state configuration remains insufficient. Live Jira and approved merged GitHub closure have fixture evidence only. OAuth and experimental app-server compatibility require verification after runtime upgrades. Remote compare-and-swap remains unavailable, and safe publication does not guarantee perpetual filesystem immutability after return. Independent Reviewer and HITL gates remain outstanding.

## QUESTIONS

No implementation question blocks Reviewer dispatch. External prerequisite completion and acceptance of the documented live limitations remain with the Orchestrator and HITL.

## NEXT_GATE

Tester → Reviewer, Lifecycle Phase `Review`, reason: all independently reproduced implementation defects pass current retesting, complete current fast tests and affected checks pass, and remaining live limitations are explicit. Reviewer evaluates code head `9b28bdd2073a983d40ccfe21e350f1140b6ff9d7` plus allowed Tester evidence changes and determines its own result independently.

Tracker item ID, work type, parent, canonical Status transition, and mutation receipt are not applicable because implementation dashboard cards were explicitly excluded. No managed tracker mutation occurred for this handoff. This final retest made no remote mutations, earlier disposable native probe writes and cleanup remain separately recorded above. No push, merge, deployment, or release approval is implied.
