# State coverage for interactive prototypes

Apply to the stateful components in the requested page. A static page does not need fabricated loading states or extra screens.

- Forms: associated labels, visible focus, required-field guidance, validation messages, submit outcome, and disabled/pending behavior when applicable. Do not use placeholders as the only labels.
- Lists and tables: meaningful populated content and empty/no-results states; include error and recovery behavior for simulated asynchronous actions.
- Dashboards: clear units, time ranges, and sample-data labels where values are illustrative. Status colors need text or another non-color cue.
- Navigation and controls: semantic buttons/links, keyboard paths, accessible names for icon buttons, and an obvious primary task.
- Responsive layout: preserve task order and readable content on mobile; do not hide essential information merely to fit.

Show meaningful state transitions with local prototype logic where requested. Do not invent production integrations, external requests, or loading indicators for the generation transport. Before completion, check the main task and its likely failure/empty path, rather than adding every possible state to every page.
