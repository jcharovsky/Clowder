# Development Workflow

Clowder delivers 1 independently shippable Feature through durable artifacts and explicit gates.

## Lifecycle

1. Product Manager validates the tracker request, provenance, urgency, and duplicates.
2. Product Manager creates or refines 1 independently shippable Feature.
3. Product Manager authors `PRD.md`, then waits for HITL approval.
4. Architect authors `TECHNICAL_DESIGN.md` and qualifying ADRs.
5. Tester authors `TEST_PLAN.md` with acceptance traceability.
6. Orchestrator validates the Ready for Development gate.
7. Developer creates a vertical slice in the Feature worktree with tests.
8. Developer runs local checks and prepares evidence.
9. Tester independently verifies the reviewed code head and hands the card to Reviewer only after Testing completes.
10. Reviewer inspects the same reviewed code head after accepting the handoff.
11. Developer remediates accepted findings and refreshes evidence.
12. HITL approves the reviewed code head and the exact attestation changes prepared for the pull request. The approval records a deterministic attestation revision over the final pull-request body, independent evidence, and non-self-referential manifest state.
13. Orchestrator passes the Ready for Merge gate with `--receipt` targeting a temporary path outside the product repository. It publishes the exact JSON receipt as a pull-request comment and verifies the durable comment before recommending merge.
14. HITL merges through the approved pull request.
15. Product Manager verifies the published receipt, merge, final CI, and linked children, then records closure evidence and transitions the parent Feature directly from `To Do` to `Done` without an intermediate player Status.

If Feature setup encounters an existing branch, worktree, or artifact directory, the Orchestrator runs `scripts/recover-feature.sh` before retrying. The command is read-only. It classifies the durable state and prints exact preservation-first actions. Completed or stale worktrees are removed only after their branch, commits, and artifacts are recoverable.

## Mapping

Every Feature maps to one provider-qualified tracker issue, Feature directory, PRD, Technical Design, Test Plan, and active branch and worktree. A complete delivery uses one pull request by default. Linear can track several deliveries of the same Feature when partial deliveries have explicit human approval. Changes to approved inputs invalidate affected downstream evidence.

Status is the canonical player or queue assignment. `To Do` is unowned, the five player Statuses each identify exactly one Active Owner, and `Done` is terminal. Lifecycle Phase is independent. Every issue has exactly one canonical phase label, using hyphens for multiword values. Jira reserves its Labels field for this value. Linear uses a dedicated phase group and preserves unrelated labels.

Jira uses Stage, Epic, Feature, Subfeature, and Bug cards. Every non-Stage card names the same Stage directly in Jira's Parent field. The custom `Child` relation expresses Epic → Feature → Subfeature → Bug decomposition with at most one linked parent.

Linear uses one existing project as the planning scope and one configured team. A project milestone can group Features as an Epic according to the configured milestone policy. Each Feature is a root and can have nested Subfeatures. A Bug belongs to the Feature or Subfeature that owns it. Stage and Epic are native planning objects, without issue ownership Status or Lifecycle Phase. Product Manager creates and refines milestone Epics with the typed planning mutation contract. Production onboarding and doctor validate existing configuration and never provision projects, states, or labels.

Every issue creation, summary or description edit, decomposition relationship change, phase update, and Status handoff uses `scripts/tracker-mutate.sh`. It selects Jira/ACLI or official Linear/MCP from configuration. The adapter validates exact source state, actor, scope, hierarchy, ownership, and phase before recording durable intent. It rereads the target and durable completion evidence before issuing a successful receipt. Planning writes use a separate typed request through the same dispatcher. See `TRACKER_RULES.md` and its provider contracts.

Only one player executes a child card at a time. In Jira a Bug belongs under a Subfeature. The parent Feature remains in `To Do` until its children finish and closure evidence verifies. Both adapters provide idempotent recovery rather than server-side compare-and-swap. Exclusive adapter writes, the journal lock on Linear, immediate verification, and one Active Owner remain required controls.

## Gates

Use `scripts/check-feature.sh --gate ready-for-development`, `ready-for-review`, and `ready-for-merge`. Review, testing, and merge approvals reference the same reviewed code head. Commits after that head may change only `feature.yaml`, `PULL_REQUEST.md`, `DELIVERY_SCOPE.json`, `evidence/reviewer.md`, and `evidence/tester.md`. The final pull-request head must pass required CI. Any other later change invalidates the merge gate. The Ready for Merge gate applies `github.review-evidence`. Schema-version `1` projects default to `clowder-attestation`, while `github-approval` adds an authenticated GitHub approval requirement. Its optional `--receipt PATH` output is created only after success, must be outside the product repository, and must be published unchanged as a pull-request comment before merge.

For Linear, bind the versioned `DELIVERY_SCOPE.json` in the Feature manifest. A partial delivery requires the Orchestrator to obtain explicit approval from the configured merge owner for the exact reviewed head and scope. Record the included and deferred IDs, reason, and effect on Feature closure in `PULL_REQUEST.md` and the corresponding GitHub description. Record the approval against the same scope with `record-approval.sh --approval merge --delivery-scope`. The Ready for Merge receipt binds that scope and the final pull-request head. After merge, run `scripts/reconcile-delivery.mjs` against the published receipt to close verified deliveries in Linear.

Onboarding configures `.clowder/hooks/pre-push` as the repository hooks path. The guard rejects direct updates and deletions of the configured base branch from that clone. HITL merges through GitHub only after the Ready for Merge gate passes. This local control is bypassable and does not claim server enforcement.

## Human decisions

HITL decides product behavior, qualifying ADRs, residual risk, pull requests, merge, deployment, and destructive actions. At session start, HITL selects 1 Git authorization mode when no mode has already been supplied. Every role follows that mode for the current repository and session. YOLO mode does not change that authority.
