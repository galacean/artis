# Artifact contract

An artifact is durable only after the host returns its project-scoped reference and revision. HTML artifacts contain a canonical entry document and local token stylesheet. Design-system artifacts contain generated `DESIGN.md`; the same generated content is also saved as a versioned project design system. Image artifacts reference a validated project image copied into an immutable revision.

Published revisions are immutable. A modification creates a new revision or a new variant according to the request. Never overwrite prior revisions or treat a streamed draft cursor as a published artifact version. A failed or pending publication must be resumed through the workflow; do not bypass its receipt.

Canvas attachment is a separate later operation. Do not claim an artifact is on the canvas unless a canvas attachment receipt confirms it.

## HTML quality evidence

Completed HTML includes `quality` in its artifact summary and document response. The immutable manifest stores the same report: schema/ruleset versions, the exact HTML + Token CSS source hash, pinned design-system reference, and bounded findings with evidence and suggestions. Both immediate and media-backed HTML publication use the same check. Findings are advisory and do not block publication. Empty findings mean no supported source hints were found; browser layout, contrast, behavior, and metric truth still need their own verification.
