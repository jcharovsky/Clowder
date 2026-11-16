# Independent Tester evidence

## STATUS

Failed Testing gate. Return to Developer with Lifecycle Phase `Remediation`. Reviewer must not begin on this implementation.

The independently tested implementation is `982a27d6d7fa349e27a7efceba34c93f6a2663bf`, compared with base `92ffa89`. This is local implementation verification, with no live pull request, CI target, or implementation tracker cards. Evidence-only changes do not approve another implementation head.

## SOURCES

- [PRD](PRD.md), [Technical Design](TECHNICAL_DESIGN.md), and [Test Plan](TEST_PLAN.md).
- [Product instructions](../../AGENTS.md), [domain context](../../CONTEXT.md), [tracker rules](../../TRACKER_RULES.md), and [Jira contract](../../JIRA_RULES.md).
- [Bridge](MCP_BRIDGE.md), [issue adapter](LINEAR_ADAPTER.md), and [planning](LINEAR_PLANNING.md) contracts.
- [Native Tester role](../../.codex/agents/tester.toml), [verify-feature](../../skills/verify-feature/SKILL.md), and [diagnosing-bugs](../../skills/diagnosing-bugs/SKILL.md).
- [Developer evidence](DEVELOPER_EVIDENCE.md), read as context and not accepted as independent proof.

## OUTPUTS

Reproducible security and integration oracles are retained under [tester-evidence](tester-evidence/). Run each command from the source repository root with installed dependencies. Each listed defect oracle intentionally exits nonzero on the tested implementation. All mutation oracles use disposable local consumers and stateful provider fixtures. They do not contact Linear or GitHub.

### T1, High, valid native child issues cannot be read

The actual authenticated official MCP `get_issue` response for disposable child `JCH-7` returned its parent's public identifier, `"parentId":"JCH-6"`. Its own public identifier and UUID were separate. The normalized contract requires UUID snapshots, but the provider representation must first be resolved. The implementation instead immediately rejects the public parent with `malformed native parent` at [linear-adapter.mjs](../../scripts/linear-adapter.mjs#L102). The hierarchy check also assumes the parent is already a UUID at line 129.

Reproduce with:

```sh
node dev/linear-compatibility/tester-evidence/native-parent.mjs
```

The minimized public `readItem` oracle models the observed provider representation with synthetic identities. It prints:

```json
{"wireParentId":"TEAM-1","expectedNormalizedParent":"00000000-0000-4000-8000-000000001001","error":"malformed native parent","remoteWrites":0}
```

This blocks Subfeature and Bug reads, successful child creation verification, relationship operations, and descendant closure validation under the documented live response shape. It violates PRD A5 and A6 and the native hierarchy and identity sections of the design. The full live ownership charter remains independently blocked by missing canonical states, but that external prerequisite does not explain or excuse this separate deterministic implementation defect.

Primary evidence is `/tmp/clowder-tester-native-parent-shape.json`, `/tmp/clowder-tester-native-parent.log`, and `/tmp/clowder-tester-native-probe-cleanup.json`. Developer must resolve native parent references through verified issue identity while preserving UUID snapshots, scope, cycle detection, and ancestry validation. Reverify actual two-level Feature → Subfeature → Bug nesting after remediation.

### T2, High, receipt publication follows replaced directories

The receipt path is checked once before remote operations in [externalPath](../../scripts/linear-adapter.mjs#L377). Publication later reopens the absolute pathname in [durableJSON](../../scripts/linear-adapter.mjs#L410). `O_NOFOLLOW` protects the leaf, but follows a replaced ancestor. Both issue and milestone planning mutations return success when the previously validated external parent is renamed and replaced with a symlink into the disposable consumer repository during completion.

Reproduce with:

```sh
node dev/linear-compatibility/tester-evidence/receipt-race.mjs
node dev/linear-compatibility/tester-evidence/planning-race.mjs
```

Both print `"swapped":true,"error":null,"wroteInside":true`. The issue case was reproduced twice. It made three fixture writes, and planning made two. Both emitted a successful receipt inside the repository, then failed the independent safety assertion.

The Ready for Merge publisher is independently affected at [check-feature.sh](../../scripts/check-feature.sh#L329) and line 374 through line 401. A configured quality command replaces the checked external parent before `mktemp` and `ln`. Reproduce with:

```sh
node dev/linear-compatibility/tester-evidence/gate-race.mjs
```

It reports `"error":null,"wroteInside":true` and gate output `"ok":true,"errors":[]`. Its consumer bootstrap follows the existing integration fixture setup, while the publication race and result assertions are independently added. Its mocked GitHub checks are fixture evidence, not live GitHub acceptance.

The same Ready for Merge publisher also reports success if a competing writer creates a directory at the receipt leaf during the quality check. Its `ln` command links into that directory instead of creating the requested regular receipt file. Reproduce with:

```sh
node dev/linear-compatibility/tester-evidence/gate-directory.mjs
```

It prints `"error":null,"receiptIsDirectory":true,"reportedPass":true`. Primary evidence is `/tmp/clowder-tester-gate-directory.log`. This is a second independently reproduced manifestation of T2's publication contract failure.

These verified affected publishers are issue receipts, planning receipts, and provider-neutral Ready for Merge receipts. The preserved Jira mutation publisher also validates the path before later linking into it at `jira-mutate.sh` lines 58 through 63 and 586. That path has analogous exposure by inspection, but no independent Jira race reproduction is claimed here.

The criterion is the design's external-only, exclusive, fail-closed publication contract and Test Plan security and path-safety coverage, affecting A4, A5, and A7. Primary logs are `/tmp/clowder-tester-receipt-race.log`, `/tmp/clowder-tester-receipt-race-repeat.log`, `/tmp/clowder-tester-planning-race.log`, and `/tmp/clowder-tester-gate-race.log`. Developer must prevent directory replacement from redirecting publication and ensure the final published artifact is the verified intended regular file. Existing receipts must remain unchanged.

## EVIDENCE

| Check | Independent result | Evidence |
| --- | --- | --- |
| Full configured validator with Python 3.13 PATH. | Passed on 2026-11-16. Both Jira mutation suites, portable scripts, static checks, schemas, and the full validator completed successfully. | `/tmp/clowder-tester-full-validation.log`. |
| Node public adapter, planning, CLI integration, bridge, and failure/recovery tests. | 84 passed, 0 failed during the independent validator. | Same validator log. |
| Bats checks. | 23 passed and 2 expected opt-in live skips. | Same validator log. |
| Authenticated official MCP read-only smoke. | Passed, `{"ok":true,"probe":"list_teams"}`. | `/tmp/clowder-tester-live-smoke.log`. |
| Native disposable parent and nonempty issue labels. | Parent public-ID mismatch observed, grouped child label present as a name on the issue. | `/tmp/clowder-tester-native-parent-shape.json` and `/tmp/clowder-tester-native-probe-cleanup.json`. |
| Native grouped label metadata. | Child metadata contains its group name in `parent`, consistent with the documented group-name representation. | `/tmp/clowder-tester-native-label-shape.json`. |
| Independent defect oracles. | Failed the expected safety and valid-input assertions, proving T1 and T2. | Commands and primary logs above. |
| UI and browser. | Excluded by explicit session instruction, no UI route used. | Orchestrator dispatch. |
| Live full canonical role workflow. | Externally blocked, independently observed missing `To Do`, Product Manager, Architect, Developer, Tester, and Reviewer in the disposable team. | `/tmp/clowder-tester-native-probe-cleanup.json`. |
| Live Jira and GitHub closure. | No live targets supplied, fixture coverage only. | PRD constraints and current validator. |

### Acceptance disposition

| Outcome | Disposition |
| --- | --- |
| A1, exclusive provider configuration. | Deterministic schema and onboarding checks pass. |
| A2, preserved Jira behavior. | Passed independently, including both Jira mutation suites and portable scripts. |
| A3, Linear health and authentication. | Fixtures and independent authenticated bridge smoke pass. Live canonical workflow prerequisites remain externally blocked. |
| A4, Feature setup and gates. | Fixture paths pass, but Ready for Merge publication fails the independent T2 race oracle. |
| A5, verified mutations and receipts. | Failed by T1 and T2 despite passing existing contract tests. |
| A6, native mapping. | Failed by actual public parent representation T1. Full canonical live workflow and deep nesting remain unverified. |
| A7, security and recovery. | Existing failure/recovery tests pass, but receipt path safety fails T2. |
| A8, setup guidance. | README and help document external ACLI and official MCP authentication separately. Independent Reviewer acceptance remains required. |

### Disposable live mutation and cleanup record

The explicitly authorized raw native probe is wire-capability testing, outside managed Clowder work tracking. It created `JCH-6` and `JCH-7` only, in the pre-existing clearly disposable project `P-JCH-1` and its disposable milestone. Both issues were independently reread as `Canceled`. The test group `6df414f8-c0af-4d81-8c05-dd94aca0a325` and its child were retired through the official MCP. The previously Completed project was not reopened or otherwise modified. No destructive deletes occurred.

Identity-only cleanup is retained at `/tmp/clowder-tester-native-probe-cleanup.json`. Group metadata and cleanup verification are retained at `/tmp/clowder-tester-native-label-shape.json` and `/tmp/clowder-tester-native-label-cleanup-verification.json`. Canceled issues and their native parent relationship remain disposable residue because deletion is unavailable. No Bug issue was created, since the first child-parent assertion exposed T1 before proceeding.

## DECISIONS

- Return the failed implementation to Developer for remediation before Reviewer dispatch.
- Do not weaken canonical state names or convert default `Todo` into `To Do` to bypass external prerequisites.
- Do not edit product code or silently repair defects in the Tester role.
- Do not create dashboard cards, as explicitly excluded by the user for this implementation.
- Preserve full raw live response identities only in local evidence outside the repository. The committed regression uses synthetic identities.

## ASSUMPTIONS

The supplied local-commit authorization permits committing assigned Tester evidence only. Push, merge, deploy, source code changes, UI operations, and unrelated tracker work remain excluded. No `.env` file was read, written, inspected, or indirectly executed.

## RISKS

The existing deterministic suite does not pin the observed public parent-ID wire shape, so its green native hierarchy charter gives false confidence for actual children. Publication oracles demonstrate a pathname check/use gap even though leaf overwrite tests pass. Canonical live workflow, live Jira behavior, live approved GitHub closure, and post-remediation deep nesting remain unproven. OAuth and experimental app-server protocol compatibility remain runtime prerequisites.

## QUESTIONS

No product question blocks the requested remediation. Acceptance of the separate external canonical-state limitation belongs to the Orchestrator and HITL.

## NEXT_GATE

Developer remediation of T1 and T2, then Tester reruns the independent failing oracles on the new exact implementation head and completes affected regression and native wire checks. Reviewer receives work only after a passing accepted Tester handoff.

Requested handoff is Tester → Developer, Lifecycle Phase `Remediation`, reason: reproducible core hierarchy incompatibility and unsafe publication, evidence: this record and the retained oracles. Tracker item ID, work type, parent, canonical Status transition, and mutation receipt are not applicable because implementation dashboard cards are explicitly excluded. No tracker state mutation occurred for this handoff. Tester evidence is complete for this failed gate, local evidence commit is permitted by the supplied Git authorization mode. Disposable probe cleanup above is distinct from implementation tracking.
