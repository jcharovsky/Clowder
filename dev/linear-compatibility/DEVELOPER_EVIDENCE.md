# Developer integration evidence

| Field | Value |
| --- | --- |
| Status | Implementation completed, independent Testing and Review pending. |
| Branch | `feat/linear-compatibility`. |
| Worktree | `/Users/jcharovsky/Documents/Programacion/Proyectos/Clowder`. |
| Starting head | `efdbd49`, following bridge slice `ef13d22`. |
| Implementation revision | The commit containing this evidence artifact. |
| Git authorization | Local commits allowed. Push, merge, deployment, UI work, and production or destructive actions excluded. |
| Work tracking | No dashboard cards, as explicitly authorized for this compatibility work. |

## STATUS

Completed the assigned local integration boundary. This record is Developer evidence and does not approve product acceptance, independent Testing, independent Review, merge, or deployment.

## SOURCES

- User scope and Orchestrator dispatch decisions recorded on 2026-11-14 through 2026-11-16.
- [PRD](PRD.md), [Technical Design](TECHNICAL_DESIGN.md), and [Test Plan](TEST_PLAN.md).
- [Product instructions](../../AGENTS.md), [domain glossary](../../CONTEXT.md), [tracker contract](../../TRACKER_RULES.md), and [Jira rules](../../JIRA_RULES.md).
- [Bridge contract](MCP_BRIDGE.md), [issue adapter contract](LINEAR_ADAPTER.md), and [native planning contract](LINEAR_PLANNING.md).
- Native Developer role and Clowder skill adaptations. Routing selects Sol/high, with the available Sol model replacing the obsolete configured model as authorized by the Orchestrator.
- The product repository has no consumer `.clowder/project.yaml`. Integration checks use separate disposable local consumer repositories.

## OUTPUTS

- Exclusive provider schemas and selected onboarding templates. Linear configuration requires the real official endpoint and adapter metadata fields. Existing ignore rules remain preserved and runtime journals are ignored.
- Read-only Linear health through the public adapter. It checks official enabled endpoint, authentication, project/team membership, milestones, seven exact states, and managed phase/type groups. Linear never invokes ACLI.
- Provider-qualified Feature references, verified native scope, neutral Linear artifacts, project/team-bound manifests, read-only recovery, provider-neutral PR bodies, and gates.
- Neutral Ready for Merge receipts bound to provider and public identifier, with schema validation and exclusive publication. The Jira adapter retains legacy receipt support. Linear closure rejects Jira-only binding.
- Explicit PM milestone Epic create/refine transactions, with strict schemas, native scoped reads, exact source snapshots, digest-bound evidence, shared lock/journal safeguards, safe recovery, and verified external receipts. Planning scope supports name and description only.
- Normal environment-name content is accepted while actual durable marker lines remain reserved.
- Stateful official-app-server/provider fixtures, substantive CLI/schema/negative tests, planning recovery tests, standalone authenticated smoke, and an opt-in disposable native charter.
- Current domain, methodology, role, launcher, skill, architecture, setup, and security documentation. Integrity-locked upstream skill files remain unchanged.

## EVIDENCE

| Check | Result | Retained evidence |
| --- | --- | --- |
| Complete configured validator with Python 3.13 PATH, ShellCheck 0.11.0, and Bats 1.14.0. | Passed. Includes 83 Node tests, 23 passing Bats cases, 2 expected live opt-in skips, portable tests, and both Jira mutation suites. | `/tmp/clowder-linear-full-validation.log`. |
| Final fast Node set after bounded planning-date removal, receipt validation, and smoke harness correction. | 84 passed, 0 failed. | `/tmp/clowder-linear-final-delta-tests.log`. |
| Authenticated official MCP smoke. | Passed. Read-only `list_teams` through the reviewed bridge. | `/tmp/clowder-linear-live-smoke-final.log`. |
| Full live charter prerequisite check. | Blocked before writes by missing exact canonical `To Do`. Authentication succeeds separately. | `/tmp/clowder-linear-live-prerequisites.json`. |
| Stateful native charter. | Passed as part of the integration suite. Covers milestone planning, Feature/Subfeature/Bug hierarchy, all five player handoffs, edits, comments, parent replacement, and verified cancellation cleanup. | `dev/tests/linear-integration.test.mjs` and final fast log. |
| Final syntax, static checks, and whitespace inspection. | Passed before local commit. | `/tmp/clowder-linear-final-static.log`. |

The complete validator ran once. The final fast set rechecked the bounded changes made while the unaffected slow suite completed. No repeated slow run was needed. The standalone smoke regression catches the former eval-argument collision that inadvertently invoked the bridge stdin CLI alongside its API call.

No remote tracker write occurred during this integration slice. Tracker item ID, work type, native parent, Lifecycle Phase, Status, and mutation receipt are inapplicable to implementation tracking because no work cards were authorized. All mutation tests use disposable local fixtures. The full live charter prerequisite failure occurred before any external mutation. No new remote residue was created.

The earlier authorized disposable protocol probe retains a Completed project, milestone, Canceled issue, and comment because native deletion is unavailable. Probe label groups are retired. Cleanup evidence remains at `/tmp/clowder-linear-native-probe-cleanup.json` and `/tmp/clowder-linear-label-probe-cleanup.json`.

## DECISIONS

- Each consumer selects exactly one provider. No existing consumer migration is required.
- Linear uses a native project scope, milestone Epic grouping, and Feature → Subfeature → Bug issue parents. No Stage or Epic issue types are invented.
- Production setup validates existing service configuration. PM milestone planning is an explicit typed mutation, separate from onboarding and issue mutations.
- Planning dates are outside this approved scope and are rejected.
- The normal ownership, phase, evidence, recovery, independent-role, and HITL gates remain enforced.
- No live PR, CI, merge, or Feature closure is claimed under this local-only scope. GitHub closure behavior is exercised with deterministic fixtures.

## ASSUMPTIONS

- The configured official Linear MCP server uses the externally authenticated Codex connection and the reviewed experimental app-server protocol.
- Production consumers supply existing canonical states and dedicated phase/type label groups.
- Exactly one active player and adapter-only tracker writes remain required serial transaction controls.

## RISKS

- The test account has only default states, including `Todo`. The canonical live role workflow remains blocked on external manual state configuration. No UI or alternate UI method was used to bypass that prerequisite.
- No live Jira target is supplied. Jira evidence is fixture and regression based.
- MCP and ACLI do not provide compare-and-swap. A writer bypassing Clowder can race the adapters.
- The experimental Codex app-server protocol requires renewed bridge and authenticated verification after runtime upgrades.
- Independent Tester and Reviewer conclusions are still required on the committed implementation head.

## QUESTIONS

No product decision blocks independent local verification. A complete live role charter requires the seven exact team states before it can run. Any acceptance of that remaining external limitation belongs to the Orchestrator and HITL.

## NEXT_GATE

Independent Tester verifies the committed local head against the PRD, Technical Design, Test Plan, fixtures, and retained evidence. Reviewer follows only after the accepted Tester handoff. No push, merge, deployment, or production transition is authorized.
