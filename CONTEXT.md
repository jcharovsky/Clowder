# Clowder Domain Context

This glossary defines the common domain. [`TRACKER_RULES.md`](TRACKER_RULES.md) defines the shared execution contract and links the provider rules.

## Tracker Provider

The one tracker selected by a consumer repository. Jira and Linear represent the same product outcomes with their native planning and decomposition models.

## Stage

The planning scope containing Epic groupings and their Features. Jira represents a Stage as the direct native Parent of every card in the scope. Linear represents the scope as a project associated with the configured team.

## Epic

A grouping of Features within the planning scope. An Epic has no independent Feature branch or pull request. Jira represents it as an Epic card. Linear represents it as a project milestone.

## Feature

An independently shippable product outcome. It owns the PRD, Technical Design, Test Plan, branch, worktree, and delivery pull requests. Its identity includes the tracker provider and public item identifier.

## Chore

An independently deliverable maintenance or migration outcome. It owns the same PRD, Technical Design, Test Plan, branch, worktree, pull request, and closure gates as a Feature. A Chore is a root and may own Subfeatures and Bugs.

## Subfeature

A bounded technical or product part of a Feature or Chore. It shares the root's branch, worktree, and delivery pull requests.

## Bug

A defect attached to the smallest relevant Subfeature in Jira, or to the Feature or Subfeature that owns it in Linear.

## Decomposition Parent

The single parent that expresses logical decomposition. Jira uses its custom Child Link. Linear uses native issue parents up to the configured maximum depth. Each Linear Feature or Chore is a root and can belong to an Epic milestone under the configured milestone policy.

## Native Parent

For Jira, the Parent field assigns each Epic, Feature, Chore, Subfeature, or Bug directly to its Stage. In Linear, a Subfeature or Bug has one native parent of type Feature, Chore, or Subfeature.

## Child Link

Jira's custom linked-work-item relation with reciprocal labels `is parent of` and `is child of`. It expresses Epic → Feature or Chore → Subfeature → Bug decomposition independently of the native Stage Parent.

## Status

The canonical execution owner or queue for a managed issue. `To Do` is unowned, the five player Statuses each identify one Active Owner, and `Done` is terminal. Native Linear planning objects do not have execution ownership Statuses.

## Status Category

Jira's native grouping for Status values. `To Do` belongs to `To Do`, the five player Statuses belong to `In Progress`, and `Done` belongs to `Done`. This category is separate from Clowder ownership.

## Lifecycle Phase

Clowder's process progression, independent from Status. Each managed issue has exactly one canonical phase label. Jira reserves its Labels field for that phase. Linear uses a dedicated phase group and preserves unrelated labels. Multiword phase labels use hyphens. Native Linear planning objects do not have execution phases.

## Active Owner

The single player role named by the current Status. The Orchestrator coordinates handoffs and never becomes the owner.
