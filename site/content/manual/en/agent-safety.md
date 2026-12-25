# Canvas Changes and Confirmation

A proposal is bound to the canvas revision used to create it. When that revision changes, the proposal becomes stale and must be recreated from the latest canvas to prevent overwriting newer edits.

## Proposals After Canvas Changes

If you or another operation edits the canvas after a proposal is created, inspect the current result. If the interface says the proposal is stale or the canvas revision no longer matches, do not reapply the old proposal. Ask the agent to create a new suggestion from the current canvas.

The canvas revision protects newer edits from being overwritten by an older proposal. When you see a canvas-changed status, confirm which edits are already present, then request the remaining change again. Do not bypass the revision check and force an old proposal to run.

## High-Risk Operations

Deleting removes target items, replacing overwrites target content, and bulk changes apply to multiple items. Check the operation targets and impact, then follow the host's confirmation prompt. If you are unsure, reject the proposal or narrow its scope.

For changes that are difficult to reverse, ask for smaller proposals and inspect the canvas after each one. If a confirmation lists multiple targets, check each target before deciding.

## While the Agent Is Working

Agent Studio locks editing controls in the current window while applying canvas operations. Other collaborating windows can still change the project canvas. Proposal commits check the shared canvas version and content; if they change, synchronize and inspect the result before requesting a new proposal. Wait for execution to finish before editing again, and check for partial changes after a failure. Integrated hosts define their own locking policy.

Agent Studio retains messages and activity while a task runs. It blocks project or conversation switching while the agent is waiting for a canvas command result or applying a proposal. Finish or stop the run, then switch and inspect the canvas.

## Requirements and Canvas Confirmation Have Separate Scope

Requirements confirmation covers the generation plan; it does not authorize arbitrary canvas edits. Canvas operations have their own policy and confirmation requirements. Generated artifacts may still need explicit insertion or version switching. See [Creative Consultation and Confirmation](../studio-creative/).

The host product sets permissions and risk levels; an agent's text cannot replace product confirmation. For developer integration, see [Canvas Bridge Integration](../canvas-agent/).
