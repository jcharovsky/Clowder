---
name: clowder-use-linear
description: Apply Clowder's Linear card content conventions to requirements, delivery summaries, document references, and native commit Resources.
---

# Use Linear in Clowder

Use this skill to prepare and review the information recorded on a Linear card managed by Clowder. Follow `TRACKER_RULES.md` and the Linear adapter for workflow, hierarchy, writes, and closure. Send the proposed content or metadata to the owning Clowder role through its normal handoff. Flag fields or links the adapter cannot record so the Orchestrator can resolve the gap.

## Card Content

1. Use a short noun phrase in English title case. State the outcome and summarize scope, current evidence, and material limitations on the card that owns them.
2. Start with `# Requirements`. Use observable acceptance outcomes and unchecked checkboxes for distinct outstanding decisions. Keep supported completed checks visible.
3. Add `# Implementation` after delivery exists. State what was delivered and verified. Put relevant external execution and remaining rollout work under `## Non-Code Changes`, with pending work marked explicitly.
4. Use `# Documents` for links to the owning Clowder artifacts relevant to the card, such as the PRD, Technical Design, Test Plan, ADRs, and versioned verification evidence. Give each link its real title and exact repository path or revision. Keep the full reasoning, plan, and evidence in the artifacts. Summarize them in the card.
5. Attach each relevant commit to the owning card's native Resources with its exact first commit-message line and full commit URL. Verify relevance and availability. Report locally committed references awaiting publication.
6. Use the human Linear assignee selected in the project configuration and an explicit native priority. Children inherit their immediate parent's assignee and priority by default. Preserve authorized exceptions and distinguish the human assignee from the Active Owner role in Clowder.

For a metadata change, prepare a snapshot-bound plan with the adapter's `previewMetadata` seam. Include only the assignee, priority, and additive Resources that need to change. Apply it through the owning Clowder role, reread the issue, and retain the external receipt. Ask the user for priority during interactive work. During autonomous work, record `priority-decision.source: inferred` and a concrete reason. For a new child, use `source: inherited` only when the immediate parent supplies the assignee and priority, and preserve that decision in the receipt. A commit Resource uses the exact first commit-message line and a full remote URL. A local commit without a remote URL remains pending evidence and is not presented as verified.

End every list item with a period. Preserve valid links, supported evidence, and unrelated metadata during edits. Verify that the resulting card matches the proposed content after the Clowder adapter applies the write.
