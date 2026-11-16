# Test Plan

| Field | Value |
| --- | --- |
| Tracker compatibility update | Jira through ACLI or Linear through the official MCP. |
| Risk | R2 |
| Artifact Status | Implemented checks, independent verification pending |
| PRD revision | 1 |

## Risk dimensions

- **Integration.** Linear MCP is authenticated externally, remote, paginated, and subject to changing tool response shapes.
- **Data integrity.** Duplicate creation, stale status, partial parent updates, and label replacement can corrupt workflow state.
- **Compatibility.** Existing Jira scripts, fixtures, schemas, and recovery behavior must continue to pass.
- **Security and privacy.** OAuth material must stay in Codex configuration and never enter repository configuration, logs, or receipts.
- **Operational cleanup.** The current MCP inventory has no issue deletion tool, so disposable tests must use cancellation and retain cleanup evidence.

## Acceptance traceability

| Acceptance outcome | Test or evidence | Owner | Status |
| --- | --- | --- | --- |
| A1 | Provider schema fixtures accept exactly one Jira or Linear provider and reject missing, mixed, or incomplete configuration. | Developer | Developer schema/onboarding checks pass, independent verification pending. |
| A2 | Existing `dev/tests/run.sh`, Jira mutation fixtures, onboarding, doctor, and recovery suites pass unchanged or with provider-neutral assertions. | Tester | Full portable/Jira regression passes, independent verification pending. |
| A3 | Offline doctor fixtures validate Linear project/team/state/phase configuration. Authenticated live doctor verifies the configured MCP server and scope. | Tester | Fixture health checks and live authentication pass. Full live scope is blocked by missing canonical states. |
| A4 | Feature setup fixtures cover Jira keys and Linear identifiers, branch names, manifests, artifacts, and gate checks. | Developer | Developer CLI integration checks pass, independent verification pending. |
| A5 | Adapter contract tests cover create, edit, parent replacement, phase, status, durable mutation comments, verified receipt, replay, and conflict rejection for both providers, plus explicit Linear user-comment requests. | Tester | Jira and Linear contract fixtures pass, independent verification pending. |
| A6 | Live Linear charter verifies project/milestone/parent/sub-issue mapping, type labels, phase label group, and canonical status IDs. | Tester | Deterministic native charter passes. Full live charter is blocked by canonical state prerequisites. |
| A7 | Negative and recovery fixtures cover stale state, duplicate markers, partial writes, MCP timeout, malformed response, auth failure, pagination, and cancellation cleanup. | Tester | Failure and recovery fixtures pass, independent verification pending. |
| A8 | README, help skill, architecture, role contracts, command help, and provider setup documentation state that ACLI and Linear MCP authentication are separate prerequisites. | Reviewer | Documentation updated, independent Review pending. |

## Automated layers

1. Shell syntax and static checks for new and changed scripts.
2. JSON Schema validation for provider configuration, Feature manifests, mutation requests, and receipts.
3. Unit tests for provider parsing, canonical state mapping, phase label preservation, identifier validation, digest markers, and cleanup classification.
4. Public adapter contract tests with stateful native Linear fixtures and the preserved Jira ACLI fixtures.
5. MCP bridge protocol tests against a fake JSONL app-server that asserts initialize, thread start, tool call, response parsing, timeout, and termination.
6. Existing Jira ACLI fixture and live-mock suites, with no live Jira dependency for this implementation.
7. Opt-in Linear live suite using the authenticated official MCP server and an explicitly disposable project.
8. Focused checks per vertical slice, followed by one complete configured validation run and `git diff --check` after integration stabilizes.

## Manual and exploratory charters

- Connect the official Linear MCP server with read/write OAuth and confirm doctor reports authenticated access without printing credentials.
- Configure a team with the seven exact Clowder state names and verify doctor rejects the default `Todo`/`In Progress` workflow when mappings are absent.
- Use an existing explicitly disposable project, create a milestone through the PM planning path, then create Feature, Subfeature, and Bug issues and verify the native hierarchy through MCP. UI work is excluded from this session.
- Add an unrelated label to an issue, change the Lifecycle Phase, and verify the unrelated label remains.
- Change an issue outside the configured project or team and verify the adapter rejects it before writing.
- Interrupt a mutation after intent and retry with the same mutation ID, then verify a single completion record and no duplicate issue.
- Run cleanup and confirm test issues are canceled, receipts are retained locally, and no production issue is touched.

## Negative, failure, recovery, migration, and rollback

- Missing or unsupported provider configuration.
- Both Jira and Linear sections present, or neither selected.
- Linear project, team, milestone, issue, or phase group resolves to a different scope.
- A Feature has no project or has a parent issue from another team.
- A Bug is created at Feature level or receives more than one parent.
- A phase update would replace unrelated labels.
- Canonical status name is missing, duplicated, or resolves to a different team state.
- MCP tool returns an error, empty content, invalid JSON, or a response missing required fields.
- Request source state is stale, mutation ID is reused with a different digest, or the provider returns a duplicate creation marker.
- Process timeout leaves an unresolved journal entry. Retry must search before creating.
- A completion comment is missing or duplicated. No success receipt is emitted.
- Cleanup cancellation fails. The test reports residue and stops further writes to that item.
- Rollback removes the Linear path and reruns Jira and provider-neutral suites. It does not mutate remote tracker data.

## Security and privacy

Tests assert that no `.env` file is read, no bearer token or OAuth artifact appears in output, and no full issue description is written to a receipt. Live test logs contain only provider, project/team IDs, issue identifiers, mutation IDs, digest prefixes, and result modes. The live test requires explicit opt-in and refuses a project that does not have the disposable marker.

## Evidence

Retain:

- Offline doctor JSON for valid and invalid provider configurations.
- Sanitized fake MCP request/response fixtures.
- Mutation receipts outside the repository for each operation and replay mode.
- The live Linear project URL, issue identifiers, and cleanup receipt, with unrelated workspace data omitted.
- Complete regression output, syntax checks, schema validation, and `git diff --check`.

Do not retain OAuth URLs, tokens, raw account profiles, unrelated issue descriptions, or `.env` contents.

## Entry and exit criteria

Testing begins when the Technical Design, provider schemas, and adapter contract are approved by the implementation gate, the Linear MCP server is authenticated, and the test team's seven canonical states are configured or an offline state fixture is available.

Testing exits when all A1–A8 evidence is current, the complete Jira regression suite passes, provider-neutral contract tests pass, the opt-in live Linear charter completes or records a concrete external limitation, all disposable issues are canceled or explicitly reported as residue, and the Reviewer accepts the final code head and documentation updates.

## Developer implementation evidence

The approved public seams are project/Feature/receipt schemas, deterministic CLI entry points, `LinearAdapter`, `LinearPlanningAdapter`, and the bridge's process boundary. Added tests cover exclusive provider configuration, selected templates, preserved ignore rules, official endpoint, authenticated metadata, unsupported protocol, no ACLI for Linear, provider/ID/scope drift, neutral artifacts, read-only recovery, PR rendering, and full mocked Ready for Merge receipts.

Planning tests cover PM authority, exact scope/source checks, marker recovery, digest reuse conflicts, safe replay, ambiguous and duplicate creates, post-intent drift, partial target timeout, unsafe receipts, required ignored journals, and the shared issue/planning lock. Ordinary Clowder environment names remain allowed while actual durable marker lines are rejected.

`dev/tests/linear-live-charter.mjs` exercises milestone planning, native hierarchy, metadata edit, comments, parent replacement, all five player handoffs, and verified cancellation cleanup. Its deterministic fixture run is automated. Live execution requires `CLOWDER_LINEAR_LIVE=1`, an onboarded `CLOWDER_LINEAR_LIVE_REPO` with a project name beginning `Clowder Disposable`, and an external `CLOWDER_LINEAR_LIVE_EVIDENCE` directory. Missing canonical states fail before writes and are recorded as an unmet prerequisite, never a successful full workflow. Live Feature closure remains dependent on an approved merged PR. Its contract is tested with GitHub fixtures because push/merge are excluded.

Retained local logs include `/tmp/clowder-linear-integration-tests.log`, `/tmp/clowder-linear-integration-adapter-tests.log`, `/tmp/clowder-linear-full-validation.log`, and `/tmp/clowder-linear-final-delta-tests.log`. The Developer handoff records the final code head, actual totals, live prerequisite evidence, and any remaining limitations. Acceptance outcomes remain subject to independent Tester and Reviewer disposition.

The complete validator passed with 83 Node tests, 23 passing Bats cases, 2 expected live opt-in skips, and both Jira mutation suites. After the isolated planning-date removal, neutral receipt validation, and standalone smoke harness correction, the final fast suite passed 84 tests. Authenticated official MCP smoke passed. `/tmp/clowder-linear-live-prerequisites.json` records the full live charter failing before writes on missing exact `To Do`. See [Developer evidence](DEVELOPER_EVIDENCE.md) for the complete handoff and evidence boundaries.

## Remediation regressions

The standard Node suite renders the observed public parent identifier on every stateful `get_issue` child response. It covers child create, edit, relationship, transition, comment, Feature descendant closure, and two-level Bug ancestry while preserving UUID snapshots, scope checks, identity checks, and cycle bounds. The independent native-parent oracle remains unchanged.

`linear-publication.test.mjs` covers canonical containment, replaced receipt ancestors, occupied file/directory/symlink leaves, the intended regular single-link receipt, and issue/planning creation publication failure followed by same-ID, same-digest replay with no duplicate writes. It runs both unchanged independent gate oracles and additionally asserts nonzero publication failure, `ok: false`, a null receipt, and reported errors. The preserved Jira transition suite reproduces the replaced-parent race at durable completion, then verifies safe replay without duplicate transitions or comments. Doctor and installer tests reject an unsupported publisher runtime. These tests run by default through `dev/scripts/validate.sh`.

## Retired metadata remediation regressions

The default `linear-metadata.test.mjs` suite checks phase group, type group, required phase child, and required type child retirement and archival through public health and both mutation paths. Each invalid case fails with a named diagnostic and no provider write or receipt. Missing/null lifecycle fields remain accepted for active metadata. Unrelated historical labels and groups remain readable and survive metadata edits and phase changes. New issues cannot newly apply inactive historical labels. Completed create retries still replay without new writes when an unrelated applied label later becomes retired or archived. Active/retired same-name entries remain ambiguous because issue reads expose names.

The stateful wire fixture retains retired groups/children when `includeArchived` is false, while the archival flag controls only archived entries. Public health CLI and live doctor fixtures reject all four retired mandatory variants without writes or false readiness. The opt-in charter regression repeats a successful run with a fresh run ID and unchanged active configured labels, then verifies a retired required group blocks a subsequent run before writes. The charter does not create, retire, restore, or provision configured labels. Historical Tester reports and oracles remain unchanged.

## Complete native descendant closure regressions

The default `linear-closure.test.mjs` suite uses the real public mutation path and published GitHub closure verifier. Faithful provider fixtures enforce project, team, parent, archival, and field-selection behavior. Cross-project and cross-team children at Feature, Subfeature, and Bug depth block closure before writes, including when they arrive on later pages. Archived unfinished descendants block closure, while a completed archived hierarchy closes and safely replays. Unrelated foreign issues stay unread.

Additional cases cover milestone, type, Status, and phase validity, any forbidden Bug child, missing/repeated cursors, duplicate public/UUID identities, and identity/parent drift between enumeration and rereads. List queries and cross-scope child rereads contain only identity/scope fields. A consumed sanitized fixture pins the actual official parent selector and minimal projection shape with public parent references, confirmed read-only against the retained canceled probe graph using both UUID and public selectors. The unchanged Reviewer oracle retains all 18 original cases.
