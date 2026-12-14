# Clowder

> # clowder <small>*(noun)*</small>
>
> <kbd>plural</kbd>&ensp;**-s**
>
> : a group of cats

Clowder combines a local development methodology with a thin Codex launcher. An Orchestrator coordinates Product Manager, Architect, Developer, Tester, and Reviewer around **one Feature at a time**. The configured tracker, Git, pull requests, CI, and versioned artifacts are durable sources of truth. The user remains the Human-in-the-Loop (HITL).

![Clowder Cover](assets/clowder-cover.png)

The current implementation provides the project contract, role definitions, artifact templates, schemas, deterministic feature setup and validation scripts, and fixture-driven checks. Clowder itself is kept as a **working directory** during development. Validation runs against a **separate consumer repository**.

## Install Clowder

Install **Node.js** and Python 3.11 or newer before installing Clowder. Receipt publication requires POSIX directory descriptors, no-follow opens, and exclusive hard links. Installation and doctor check these capabilities and reject unsupported runtimes. See [receipt publication](dev/ARCHITECTURE.md#external-receipt-publication) for filesystem guarantees.

Install the **pinned Node.js runtime dependencies**, 5 role definitions, native Clowder skills, and 16 bundled upstream skills into the user Codex directory, after reviewing the proposed changes:

```sh
scripts/install.sh --codex-home /absolute/path/to/.codex
```

The 16 upstream skills are authored by **Matt Pocock** and sourced from the [Matt Pocock Skills Repository](https://github.com/mattpocock/skills). Clowder packages an **integrity-locked snapshot** under the upstream MIT License. See [Third-Party Notices](THIRD_PARTY_NOTICES.md).

The native skills include `clowder-verify-feature-ui`, the UI acceptance and visual evidence subskill of `verify-feature`, `clowder-use-playwright` for browser operation, and `clowder-use-linear` for Linear card content and evidence references.

Review and add the `Clowder` alias printed by the installer.

## Set Up a Product Repository

Run onboarding from the Clowder directory:

```sh
scripts/onboard.sh \
  --repo /absolute/path/to/product \
  --name "Product Name" \
  --jira-project ABC \
  --jira-user ACCOUNT_ID \
  --base-branch main
```

Onboarding installs the versioned Clowder pre-push guard and configures the consumer clone to **reject direct base-branch updates**. `scripts/doctor.sh` verifies this local guard. Configured review evidence, CI evidence, the **Ready for Merge gate**, its durable pull-request receipt, and **HITL** remain mandatory because the local guard is bypassable. `scripts/tracker-mutate.sh` selects the configured Jira/ACLI or official Linear/MCP adapter, validates exact state and authority, and emits verified receipts with safe retries.

Complete the generated `.clowder/project.yaml` with the selected provider scope, GitHub repository, approval owners, quality commands, required CI checks, and any project-specific risk rules.

Each repository selects exactly one provider and contains only its configuration section. Clowder supports one Linear project and one configured team per consumer repository. Select Linear during onboarding and provide its project and team names:

```sh
scripts/onboard.sh \
  --repo /absolute/path/to/product \
  --name "Product Name" \
  --provider linear \
  --linear-project "Product Project" \
  --linear-team JCH \
  --base-branch main
```

Linear uses its native project, milestone, issue, and parent/sub-issue hierarchy. The project is the planning scope, a milestone represents an Epic, and nested issues represent Features, Chores, Subfeatures, and Bugs. Configure the seven Clowder workflow states on the Linear team manually because the official MCP server currently exposes state discovery but not state creation. The Linear MCP server is an external prerequisite. Authenticate it in Codex with `codex mcp add linear --url https://mcp.linear.app/mcp` followed by `codex mcp login linear`. Clowder never stores OAuth material or installs either provider integration.

### Linear Requirements

Production setup validates existing Linear configuration without provisioning projects, states, or labels. Configure:

- An existing project associated with the configured team.
- The exact team states `To Do`, `Product Manager`, `Architect`, `Developer`, `Tester`, `Reviewer`, and `Done`. Default `Todo` does not satisfy this contract.
- A dedicated Lifecycle Phase label group with every canonical phase label from [the tracker contract](TRACKER_RULES.md#canonical-phase-labels).
- A distinct work-type group with `Clowder Feature`, `Clowder Subfeature`, and `Clowder Bug`. Add `Chore: Clowder Chore` to `linear.type-labels` to enable the independent Chore root. The optional map selects other unique names or UUIDs. Unrelated labels, including default `Feature` and `Bug`, remain preserved.
- An eligible human assignee in `linear.user`. Every new managed issue has a native priority from 1 to 4.
- A milestone for Epic grouping when `linear.milestone-policy` is `required`. The `optional` policy allows Features without milestones. Product Manager creates and refines milestones through the [typed planning mutation path](TRACKER_RULES.md#linear-planning-mutations).
- An enabled Codex MCP server named `linear` using `https://mcp.linear.app/mcp`, with `linear.integration: mcp` and the same `linear.mcp-endpoint` in the project configuration.

Run `scripts/doctor.sh --repo /path/to/product --offline` for local configuration checks, then run it without `--offline` to validate endpoint, authentication, project/team membership, milestones, states, and both managed label groups. Required label groups and children must be active. Retired or archived managed labels fail readiness without automatic restore or provisioning. Unrelated historical labels already present on issues are preserved. A missing prerequisite or unsupported experimental Codex app-server protocol fails with remediation. ACLI is not checked or invoked for Linear.

Feature setup accepts `linear:TEAM-123` or the configured provider's public identifier. Linear setup, including `--dry-run`, reads the issue and validates native scope. It creates `TRACKER_FEATURE.md` and a manifest with provider, public ID, and project/team binding. Jira setup retains `JIRA_FEATURE.md`. See [the tracker contract](TRACKER_RULES.md#linear-issue-adapter-contract) for requests, reads, recovery, and closure evidence.

### Jira Requirements

Create or configure the Jira project and board manually with these exact Clowder requirements:

- **Work types:** `Stage`, `Epic`, `Feature`, `Chore`, `Subfeature`, and `Bug`.
- **Statuses and same-named board columns, in order:** `To Do`, `Product Manager`, `Architect`, `Developer`, `Tester`, `Reviewer`, and `Done`.
- **Status Categories:** `To Do` uses `To Do`, the 5 role Statuses use `In Progress`, and `Done` uses `Done`.
- **Native Parent:** every Epic, Feature, Chore, Subfeature, and Bug directly names the same Stage as its Jira Parent.
- **Linked work-item relation:** `Child`, with reciprocal labels `is parent of` and `is child of`.
- **Linked hierarchy:** Epic → Feature or Chore → Subfeature → Bug. Each child has at most 1 linked parent. A Chore is a root and can own its own decomposition.
- **Lifecycle Phase field:** Jira's native `Labels` field. It must be visible and editable. Clowder uses exactly 1 label per card and does not require a custom Lifecycle Phase field. For example, Development uses `Development`, while Ready for Development uses `Ready-for-Development`.
- **Managed assignee:** `.clowder/project.yaml` stores the stable human Jira account ID under `jira.user`. New managed cards require this value and receive it through ACLI's `--assignee` option. Existing cards and recovery records remain readable without it.
- **Permissions:** the connected Jira identity can browse the project, search, create, edit, link, transition, and comment on work items, including editing Parent and Labels.

The **board name and Jira project key must match** `.clowder/project.yaml`. Clowder operates on **Jira Status rather than board columns**. Jira maps every Status to its same-named column. Additional Jira views do not affect Clowder.

Set `jira.integration` to `acli`, authenticate ACLI, then verify Labels access and full readiness:

```sh
scripts/verify-jira-lifecycle-labels.sh ABC
scripts/doctor.sh --repo /absolute/path/to/product
```

Doctor validates the configured contract, live Jira project access, canonical Statuses, work types, and Labels access. Board-column mappings and Status Categories remain Jira-managed configuration and must match the checklist above.

Live Jira assignee eligibility uses the official read-only REST endpoint. Configure `jira.rest-base-url` or provide `CLOWDER_JIRA_REST_BASE_URL`, and provide the externally managed `CLOWDER_JIRA_REST_AUTHORIZATION` value for the request. Clowder does not read `.env`, store credentials, or use REST for Jira writes. Missing or ambiguous eligibility blocks new managed card creation.

Project, Feature, and handoff documents are evaluated through the Ajv version pinned in `package-lock.json`.

From the onboarded product repository, run:

```sh
Clowder
```

For local validation without external integrations:

```sh
scripts/doctor.sh --repo /path/to/consumer --offline
scripts/start-feature.sh --repo /path/to/consumer JIRA-123 feature-name --dry-run
scripts/start-feature.sh --repo /path/to/consumer --work-type Chore JIRA-124 db-migration --dry-run
```

To reassign existing managed Jira or Linear cards to the configured `jira.user` or `linear.user`, generate a read-only preview outside the consumer repository and then apply that exact plan with durable external receipts:

```sh
node scripts/assignment-batch.mjs preview --repo /path/to/consumer --plan /tmp/assignment-plan.json [--allowlist /tmp/allowlist.json]
node scripts/assignment-batch.mjs apply --repo /path/to/consumer --plan /tmp/assignment-plan.json --receipt-dir /tmp/assignment-receipts
```

When Feature setup reports an existing branch, worktree, or artifact directory, inspect it without mutation:

```sh
scripts/recover-feature.sh --repo /path/to/consumer --json JIRA-123 feature-name
```

The classifier reports the durable state and exact preservation-first repair actions. It **does not change Git or the filesystem**.

The common contract lives in `TRACKER_RULES.md`, with Jira details in `JIRA_RULES.md` and Linear details in the linked adapter and planning contracts. The Orchestrator requires `scripts/tracker-mutate.sh` for every supported tracker write and rejects mutations or handoffs without verified receipts. Linear merge receipts bind `tracker-provider: linear` and the public `tracker-id`.

## Develop Clowder

Development-only architecture, tests, fixtures, validation tooling, and toolchain pins live under `dev/`. See [Clowder Architecture](dev/ARCHITECTURE.md) for the current system design.

Install the pinned development tools on macOS:

```sh
brew install shellcheck bats-core
```

Install Node.js dependencies and run the complete regression suite:

```sh
npm ci
dev/scripts/validate.sh
```
