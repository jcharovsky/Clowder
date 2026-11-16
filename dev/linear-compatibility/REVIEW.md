# Independent Reviewer record

## STATUS

Failed local review on 2026-11-16. Spec has one P1 blocker, R1. Standards has no additional findings. Request Reviewer → Developer with Lifecycle Phase `Remediation`. This record does not approve the implementation or a release.

Pinned base: `92ffa89b4c8108cdee113b01d013ad63b54347f4`. Reviewed code head: `9b28bdd2073a983d40ccfe21e350f1140b6ff9d7`. Checkout at review: `6cc335cfb4322bd2b4cffd316073d4f643105568`. The latter adds only `TESTER_ACCEPTANCE.md` and its independent metadata oracle relative to the reviewed code. This review adds evidence only.

## SOURCES

- [Current Tester acceptance](TESTER_ACCEPTANCE.md), read before beginning review, plus preserved historical Tester findings and retest evidence.
- [Approved PRD](PRD.md), [Technical Design](TECHNICAL_DESIGN.md), [Test Plan](TEST_PLAN.md), [Developer evidence](DEVELOPER_EVIDENCE.md), [T1/T2 remediation](REMEDIATION_EVIDENCE.md), and [T3 remediation](T3_REMEDIATION_EVIDENCE.md).
- [Issue contract](LINEAR_ADAPTER.md), [planning contract](LINEAR_PLANNING.md), [bridge contract](MCP_BRIDGE.md), and [publication contract](RECEIPT_PUBLICATION.md).
- Product `AGENTS.md`, `CONTEXT.md`, `TRACKER_RULES.md`, `JIRA_RULES.md`, `QUALITY_GATES.md`, `SECURITY_MODEL.md`, `ROLE_CONTRACTS.md`, `HANDOFF_PROTOCOL.md`, `dev/ARCHITECTURE.md`, and native `.codex/agents/` contracts. No separate Feature ADR was present, the approved Technical Design records the applicable decisions.
- Bundled reviewed `code-review`, `codebase-design`, and `domain-modeling`, applied under `UPSTREAM_SKILLS.md`. Spec and Standards were performed sequentially in this role, without subagents or upstream tracker setup. `diagnosing-bugs` supplied the public reproduction method for R1, with remediation excluded.
- Production diff `git diff 92ffa89b4c8108cdee113b01d013ad63b54347f4..9b28bdd2073a983d40ccfe21e350f1140b6ff9d7`, current schemas, CLI entry points, provider fixtures, tests, commit history, and retained validator logs.
- Official Linear MCP tool inventory supplied at `/tmp/clowder-linear-tools-current.json`. Relevant public schema fields are preserved in [the contract excerpt](reviewer-evidence/descendant-tool-contract.json). Linear documents that subissues can use other [teams](https://linear.app/docs/teams) and [projects](https://linear.app/docs/projects).

## OUTPUTS

### Spec

**R1, P1 blocker: enumerate every native child before applying scope validation.**

`scripts/linear-adapter.mjs:319`, `:324`, and `:328` pass configured `project` and `team` alongside `parentId` to `list_issues` in `validateClosure`. These filters omit real children assigned to another project or team. The subsequent ancestry and scope checks therefore never inspect them. An otherwise completed Feature can close to `Done` and publish a passed mutation receipt while an actual descendant remains `Developer`. The same omission can hide forbidden children underneath a Bug.

Primary evidence is the [public mutation oracle](reviewer-evidence/descendant-scope.mjs) and its [18 recorded cases](reviewer-evidence/descendant-scope-results.json). It uses the real `LinearAdapter.mutate`, schemas, durable records, publisher, and GitHub closure verifier with synthetic provider and GitHub responses. The provider wrapper implements the documented project, team, parent, and archival filters. It makes no remote call. With project/team filters respected, all six cross-scope cases close and publish a successful receipt. Removing only those provider filters causes all six controls to reject. Six archived-child controls also reject correctly, because every closure query already sets `includeArchived: true`.

Violated sources: PRD A4 and A6 require preserved closure invariants and validated native hierarchy. Technical Design, “Feature identity and gates”, requires all native descendants Done/Complete. `LINEAR_ADAPTER.md`, “Feature closure”, requires every native Subfeature and Bug to be Done/Complete with valid project, team, milestone, and parent relationships, and forbids Bug children. The Product Manager role likewise requires independent rereads of every native decomposition child.

Required outcome: enumerate the complete parent relationship without filters that can hide invalid descendants, drain pagination, and reject any invalid or unfinished child before closure writes or successful receipts. Keep archived children included. Use only the minimal identity and scope metadata needed to detect cross-scope children, avoid retrieving unrelated issue content, and document any broadened descendant discovery accurately. Add public mutation regressions at all three depths, including later-page invalid children and archived children. Make the provider fixtures honor real project/team/archive filters. The existing shared and adapter-local fixtures ignore project/team filters, which explains the green closure test despite this defect. Preserve the successful valid-closure and recovery cases.

### Standards

No additional blocking or advisory finding. The reviewed code preserves the selected-provider dispatcher, separate PM planning authority, canonical glossary, sequential role ownership, and revision-bound gates. Shared transaction primitives and descriptor-based publication centralize the applicable recovery and filesystem rules. The bridge keeps authentication external and sanitizes upstream failure content. Metadata identity remains distinct from active-label usability, preserving historical unrelated labels and completed replay. README and help document prerequisites and validation-only setup. The bundled skill snapshot and integrity lock are unchanged by this Feature.

The R1 correctness and test-fidelity failure is recorded on the Spec axis above. This Standards result does not approve the failing behavior. Remote compare-and-swap and perpetual filesystem immutability are documented MVP limitations, with no additional unsupported security finding raised.

## EVIDENCE

| Review check | Result | Primary evidence |
| --- | --- | --- |
| Public descendant completeness oracle, 18 cases. | Exit 1, six scope-filter cases wrongly close and publish, all 12 controls reject. | [Oracle](reviewer-evidence/descendant-scope.mjs), [recorded output](reviewer-evidence/descendant-scope-results.json), `/tmp/clowder-review-descendant-scope.stderr`. |
| Fresh adapter, planning, and metadata tests. | 71 passed, 0 failed, 0 skipped. | `/tmp/clowder-review-focused.log`. |
| Unchanged native-parent oracle. | Passed, normalized parent UUID, zero writes. | `/tmp/clowder-review-native-parent.log`. |
| Unchanged retired-metadata oracle. | Four mandatory variants rejected health, zero writes. | `/tmp/clowder-review-retired-metadata.log`. |
| Unchanged actual publication-boundary oracle. | Four passed. | `/tmp/clowder-review-publication-boundaries.log`. |
| Current independent Tester results inspected. | 112 Node and 11 affected Bats passed, six original oracles passed. | `TESTER_ACCEPTANCE.md`, `/tmp/clowder-tester-final-node.log`, `/tmp/clowder-tester-final-bats.log`, `/tmp/clowder-tester-final-oracles.json`. |
| Historical full validator inspected. | Passed on the earlier T1/T2 remediation head, including both Jira suites, portable tests, static checks, 24 Bats passes, and two expected live skips. | `/tmp/clowder-remediation-full-validation.log`, explicitly historical. |
| Reviewer evidence syntax, JSON, and whitespace. | Passed. | `node --check`, JSON parsing, and `git diff --check`. |

The fresh focused run used `PATH=/opt/homebrew/opt/python@3.13/libexec/bin:$PATH node --test dev/tests/linear-adapter.test.mjs dev/tests/linear-planning.test.mjs dev/tests/linear-metadata.test.mjs`. The publication oracle initially rejected the default unsupported Python runtime as designed, then passed under the supported Python path. No full slow validator was repeated. These are local checks, no current PR CI run or live GitHub closure is supplied or claimed.

Reproduce R1 from the source repository with installed dependencies and the supported Python runtime:

```sh
PATH=/opt/homebrew/opt/python@3.13/libexec/bin:$PATH node dev/linear-compatibility/reviewer-evidence/descendant-scope.mjs
```

Exit 1 is the observed defect on the reviewed head. After remediation, every case must retain an unclosed Feature and produce no success receipt, yielding exit 0. The oracle cleans up its temporary local consumers and synthetic receipts.

## DECISIONS

- Reject local implementation approval until R1 is resolved and independently tested.
- Preserve T1, T2, and T3 acceptance for the reviewed behavior. R1 does not invalidate their independently reproduced fixes.
- Return one bounded correctness finding, with no silent code changes or unrelated refactor request.
- Use the supplied autonomous local-commit mode for Reviewer evidence only. Push, amendment, merge, deployment, UI work, `.env` access, and subagents remain excluded.
- Create no implementation tracker card under the explicit no-dashboard override.

## ASSUMPTIONS

The source repository intentionally has no consumer `.clowder/project.yaml`. The assigned branch is `feat/linear-compatibility`. Exactly one player was active for this review. The approved PRD and recorded user decisions replace implementation tracker cards for this expressly excluded dashboard scope. Synthetic provider filters follow the current official tool contract and documented native cross-project and cross-team relationships.

## RISKS

R1 permits false terminal completion and a passed receipt despite unfinished or invalid native descendants. The full canonical live role charter also remains blocked by external missing team states, as recorded by Tester. Live Jira, final-head CI, an approved merged GitHub target, and live closure are unavailable. The experimental app-server still requires renewed compatibility verification after upgrades. The review performed no remote writes and introduced no remote residue.

## QUESTIONS

No user decision is needed for bounded R1 remediation. The Orchestrator and HITL retain external prerequisite disposition, residual-risk acceptance, and any later PR or release decisions.

## NEXT_GATE

Reviewer → Developer, Lifecycle Phase `Remediation`, reason: R1 violates native descendant completeness and closure invariants. Developer corrects the bounded finding and adds faithful public regressions. Then Tester independently reruns this oracle and affected closure, pagination, archival, and recovery tests. Reviewer rechecks R1 and the affected diff only after the durable passing Tester handoff.

Tracker item ID, work type, parent, Active Owner, canonical Status transition, and mutation receipt are not applicable because implementation dashboard tracking was explicitly excluded. No tracker card creation, relationship edit, phase mutation, Status transition, or remote mutation occurred. Requested role handoff is Reviewer → Developer, requested phase is `Remediation`, and findings and evidence are R1 and the linked primary artifacts above. No release gate is passed and no push, merge, deployment, or live-workflow completion is authorized.
