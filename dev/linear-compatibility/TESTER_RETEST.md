# Independent remediation retest

## STATUS

Failed Testing gate on implementation `319c478c71e38993354a139017c53bb63509acf4`. Historical findings T1 and T2 pass independent retesting. A newly reproduced prerequisite-validation defect T3 requires Developer remediation before Reviewer dispatch.

This is local implementation verification. The source repository intentionally has no consumer `.clowder/project.yaml`, implementation dashboard cards, live PR, or CI target. The [historical failed Tester record](TESTER_EVIDENCE.md) and its five original oracles remain unchanged.

## SOURCES

- [PRD](PRD.md), [Technical Design](TECHNICAL_DESIGN.md), [Test Plan](TEST_PLAN.md), [receipt publication contract](RECEIPT_PUBLICATION.md), and [Developer remediation evidence](REMEDIATION_EVIDENCE.md).
- Product `AGENTS.md`, `CONTEXT.md`, `TRACKER_RULES.md`, `JIRA_RULES.md`, native Tester role, local `verify-feature` and `diagnosing-bugs` skills, and the previously read bridge, issue, and planning contracts.
- Exact current code head and the unchanged historical Tester oracles, verified using `git diff --exit-code 64c5623..319c478 -- dev/linear-compatibility/tester-evidence/` before adding new evidence.
- Actual authenticated official MCP responses from explicitly disposable objects, and its `retire_issue_label` tool description retained in `/tmp/clowder-linear-tools.json`.

## OUTPUTS

### Original findings retested

All five original commands were run unchanged from the source repository root and exited zero:

```sh
node dev/linear-compatibility/tester-evidence/native-parent.mjs
node dev/linear-compatibility/tester-evidence/receipt-race.mjs
node dev/linear-compatibility/tester-evidence/planning-race.mjs
node dev/linear-compatibility/tester-evidence/gate-race.mjs
node dev/linear-compatibility/tester-evidence/gate-directory.mjs
```

T1 now resolves public parent references to verified UUID snapshots. The original oracle reports `error:null` with zero writes. Current stateful provider tests expose public parent references and pass hierarchy, scope, cycle, child-operation, and closure cases.

T2 now rejects the replaced directory for issue, planning, and gate publication. The issue and planning oracles report `wroteInside:false` and a publication error. Ready for Merge rejects both directory replacement and an occupied directory leaf. Its current regression independently checks nonzero exit, `ok:false`, `receipt:null`, and errors.

An additional independent [publication boundary oracle](tester-evidence/publication-boundaries.py) injects changes immediately after the actual hard-link operation. Parent replacement fails without publishing inside the consumer, foreign leaf replacement fails without deleting the competing content, and an extra hard link fails the single-link requirement. A stable external symbolic alias successfully publishes the exact private regular single-link file. Run it with Python 3.11+:

```sh
python3 dev/linear-compatibility/tester-evidence/publication-boundaries.py
```

### T3, Medium, health accepts retired mandatory labels

The actual official MCP lists retired labels with `archivedAt:null` and a populated `retiredAt`. This applies to both the group and child. The official `retire_issue_label` description explicitly says retired labels cannot be applied to new issues. Retirement and archival are distinct native fields.

At [linear-adapter.mjs](../../scripts/linear-adapter.mjs#L77), discovery rejects `archivedAt` but ignores `retiredAt`. Its subsequent managed group and required label resolution accepts these unusable prerequisites. Consequently public `checkLinearHealth` reports `ok:true` when the configured phase group, type group, required phase, or required work-type label is retired.

Reproduce without remote calls or writes:

```sh
node dev/linear-compatibility/tester-evidence/retired-metadata.mjs
```

The independent public-health oracle pins the observed `retiredAt` representation on each of four managed metadata candidates. All incorrectly report `healthPassed:true`, `error:null`, and `writes:0`, then the expected rejection assertion fails. This violates PRD A3 and the design's requirement to validate managed phase/type prerequisites before work. Doctor and onboarding can report readiness even though a required label cannot be applied to new managed issues.

Primary evidence is `/tmp/clowder-tester-retired-metadata.log`, `/tmp/clowder-tester-retest-label-retirement-shape.json`, and the official tool description in `/tmp/clowder-linear-tools.json`. A sanitized native shape is retained in [native-retest-sanitized.json](tester-evidence/native-retest-sanitized.json). Developer must reject retired configured groups and required labels before writes while preserving legitimate unrelated historical issue labels. Tester has not changed product code.

## EVIDENCE

| Independent check | Result | Primary evidence |
| --- | --- | --- |
| Five unchanged historical defect oracles. | Five passed. | `/tmp/clowder-tester-retest-oracles.json` and its per-oracle log paths. |
| Current complete fast Node suite. | 91 passed, 0 failed. | `/tmp/clowder-tester-retest-node.log`. |
| Jira transition suite, including failed-publication same-ID recovery. | Passed. | `/tmp/clowder-tester-retest-jira-transition.log`. |
| Jira entity, edit, and relationship regression suite. | Passed. | `/tmp/clowder-tester-retest-jira-entities.log`. |
| Affected doctor, installer runtime, Feature gate, and provider Bats. | 11 passed. | `/tmp/clowder-tester-retest-bats.log`. |
| Python POSIX capability check, affected shell ShellCheck, and whitespace. | Passed. | Commands executed against the pinned implementation. |
| Independent publication hard-link boundary checks. | Four passed. | `/tmp/clowder-tester-retest-publication-boundaries.log`. |
| Actual native two-level hierarchy, public references, grouped labels, and cleanup. | Passed, with supplemental read-only confirmation. | `/tmp/clowder-tester-retest-native-cleanup.json`, `/tmp/clowder-tester-retest-native-postcheck.log`, and `/tmp/clowder-tester-retest-label-retirement-shape.json`. |
| New retired-metadata health oracle. | Failed expected rejection, T3. | `/tmp/clowder-tester-retired-metadata.log`. |

The full slow validator was not repeated because the earlier independent run passed on `982a27d` and this retest independently executed the current complete fast suite plus affected Jira, gate, runtime, security, and recovery paths. Developer's full remediation run is context only and is not counted as independent evidence. No module-installation contention or unexplained test failure occurred.

### Native capability and cleanup

An independently executed raw official-MCP probe reused only the existing clearly disposable Completed project `P-JCH-1` and its test milestone. It created `JCH-8` as Feature, `JCH-9` as Subfeature, and `JCH-10` as Bug with two successive parent edges. Actual `get_issue` responses returned public parent identifiers. Rereading those identifiers yielded the expected parent UUIDs. Every issue had a nonempty grouped child-label set, and child-label metadata identified the native group by name.

All three issues were reread as `Canceled`. The temporary group `e6195b24-02f9-4112-b789-8c8b0f9db8fe` and child `413a0014-fe01-4db5-b0c1-7813093dbaa8` both carry the same verified `retiredAt` timestamp. The project remained Completed. Canceled issues and retired labels remain disposable residue, no destructive deletion or production object modification occurred. Identity-only evidence remains outside the repository at `/tmp/clowder-tester-retest-native-cleanup.json`.

The first probe harness mistakenly compared project status objects by reference and initially assumed retirement removed labels from discovery. Supplemental read-only verification compared status values deeply, checked actual `retiredAt` timestamps, and reverified all three canceled issues and both native parent edges. That postcheck exited zero. These harness assertions were corrected without changing product code or repeating live mutations.

This probe proves raw native wire capability, not a complete canonical managed workflow. Fresh team-state discovery still lacked exact `To Do`, Product Manager, Architect, Developer, Tester, and Reviewer. No state names were weakened. UI routes remain explicitly excluded.

### Acceptance disposition

A1 provider configuration remains passing in current fixtures. A2 affected Jira behavior passes independently. A3 fails T3, while authentication and missing-state rejection are separately evidenced. A4, A5, and A7 pass affected T1/T2 retesting, including publication recovery. A6 now has actual two-level native hierarchy and nonempty grouped-label evidence, while full managed live workflow remains externally blocked. A8 documentation and final acceptance remain subject to independent Reviewer evaluation. Live Jira and approved merged GitHub closure have fixture coverage only.

## DECISIONS

- Accept T1 and T2 remediation within the independently tested scope.
- Return T3 to Developer before Reviewer dispatch.
- Keep external canonical-state limitations separate from implementation defects.
- Preserve historical Tester evidence and original oracles unchanged.
- Do not create implementation dashboard cards or change product code.

## ASSUMPTIONS

The supplied Git mode authorizes local evidence commits only. No push, merge, deployment, `.env` access, UI route, or sub-agent work occurred. Disposable raw probes use the explicit account-testing grant and are separate from managed workflow mutations.

## RISKS

Canonical managed live workflow remains blocked by missing team states. Retired metadata may still appear in native lists and must not be confused with valid new-issue prerequisites. Remote compare-and-swap remains unavailable, and descriptor publication cannot guarantee perpetual filesystem immutability after return. Live Jira and approved merged GitHub closure remain outside the supplied environment.

## QUESTIONS

No product question blocks T3 remediation. Acceptance of external workflow-state limitations remains with the Orchestrator and HITL.

## NEXT_GATE

Tester → Developer with Lifecycle Phase `Remediation`, reason: newly reproduced T3 false health result for unusable mandatory labels, evidence: this record, the public-health oracle, and primary native metadata. Reviewer must wait for the accepted passing Tester handoff on a subsequent implementation head.

Tracker item ID, work type, parent, canonical Status transition, and mutation receipt are not applicable because implementation dashboard cards were explicitly excluded. No managed tracker mutation occurred for this handoff. Native disposable probe writes and verified cleanup are recorded separately above.
