---
name: clowder-verify-feature-ui
description: Subskill of verify-feature for UI acceptance checks and visual evidence in the repository and worktree under test.
---

# Verify Feature UI

This is the UI subskill of `verify-feature`. Invoke it for UI checks within independent Feature verification. The parent skill owns the test matrix, acceptance decisions, defect handoff, and Clowder gates.

1. Read the approved acceptance requirements and Test Plan. Select at least one distinct case per relevant UI checkbox and verify requirements expressed as prose. Run cases through the normal user workflow, including failure cases required by the plan.
2. Identify the target worktree, application URL, environment, and viewport. Use the product's documented startup command. Verify that any reused server or browser session belongs to the intended environment.
3. Use `clowder-use-playwright` for browser interaction. Exercise the actual delivery surface when it affects acceptance. Compare equivalent inputs and viewport or reading-pane widths when the requirement covers multiple surfaces.
4. Capture a screenshot for static behavior and a short recording for timing or a sequence when the available tools support it. For native workflows, use the approved platform capture tool. Frame the smallest area that proves the result. Review the complete artifact and remove sensitive information before sharing it.
5. Record the requirement, target environment, expected behavior, observed result, evidence, and any blocker in the Clowder Tester record. Use Clowder's tracker adapter for any issue update or evidence comment.

For an explicitly requested CURA setup, use the [CURA reference](references/cura.md). Treat other products' setup instructions as repository-specific.
