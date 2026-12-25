# Review and Apply Suggestions

A proposal contains one or more canvas operations. Agent Studio automatically executes valid proposals that need no confirmation. Operations requiring confirmation wait for Apply or Reject. Integrated hosts may use another policy.

## Review a Suggestion

Check targets, expected changes, and scope. Studio's proposal status row shows validation/execution state and intent; pending confirmations also show risk and actions. Integrated hosts present their own details. Validation is not execution success: check the final state and canvas.

Proposals requiring confirmation display an Apply/Reject card for your decision.

## Understand Proposal Status

| Interface status | Meaning | What to do |
| --- | --- | --- |
| Validating | The product is checking the operations and targets | Wait for validation; do not submit again |
| Can apply / confirmation required | Validation passed; automatic execution or a user decision follows | Wait, or review targets, scope, and risk before confirming |
| Applying | The operation has been submitted to the canvas | Wait for completion and avoid editing simultaneously |
| Applied | The canvas reports that the operation completed | Inspect the result before continuing |
| Canvas changed | The proposal is based on an outdated state | Review the current canvas and request a new proposal |
| Unsupported | The host or current selection cannot perform this operation | Change the target or use a manual product action |
| Failed | Execution or result synchronization failed | Check the error and current canvas before retrying |

## Apply or Reject

For a pending confirmation, choose Apply if it matches your intent, or Reject and describe the change needed. Wait for Applied and inspect the canvas. Confirming creative requirements or previewing a UI artifact is a separate step and does not apply this proposal.

Reject appears only for explicit confirmation. Valid operations without that requirement run automatically; waiting for a button will not prevent execution. To discuss first, request suggestions without modification. After execution, inspect the result and use supported canvas undo or request a revision.

## If an Operation Fails

If a proposal fails or only some changes are completed, read the interface error and status first. Check the current canvas before deciding whether to retry, split the task, or request a new suggestion. Avoid repeating an operation while its state is unclear.

Retry Submission and Retry Synchronization recover result reporting and persistence; they do not mean regenerate. The canvas change may already exist while reporting is pending. Inspect state and use the recovery control rather than resending the modification to replace missing result reporting.

For canvas changes that happen after a proposal is created, see [Canvas Changes and Confirmation](../agent-safety/).
