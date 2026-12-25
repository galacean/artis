---
name: slides
description: Create or revise a paginated SVG presentation on the Artis canvas from a topic, source notes or finished SVG pages. Use for slide decks, PPT, 幻灯片, 演示文稿, and PPT Master svg_final imports.
---

# Slides

Deliver one presentation card in the user's language. Use the `slides_publish` tool. The host handles the manifest, JSX, validation, canvas and save receipt.

## Default to one pass

- Follow the supplied audience, page count, source facts, ordering and visual constraints. Decide any missing style or length yourself. Only pause for a missing essential source, conflicting requirements, or a requested review. Do not make the user approve themes or an outline by default.
- If finished SVG pages already exist, **skip authoring**. Call `slides_publish` with a stable short ASCII `id`, a descriptive `title`, and the workspace-relative `directory` such as `scratch/report/svg_final`. Files are ordered numerically. Supply `order` with every filename once only when the source specifies another order. Keep the originals intact.
- For new slides, decide the takeaway of each page silently. Open with a specific claim, support it with evidence or an example, close with a decision or next step. Respect short requests. Omit unsupported numbers, citations and decorative filler.
- For short decks send `id`, `title` and `pages` (ordered complete SVG strings) in **one** tool call. With writable workspace access and a long deck, prepare individual pages in `scratch/<id>/svg_final/` with zero-padded names and publish that directory once. Do not create planning files, a deck.json, TSX, or extra canvas items.

## Page quality

Use self-contained SVG with xmlns="http://www.w3.org/2000/svg" and a common viewBox, normally 0 0 1280 720. Use one palette, grid and type hierarchy. Give the title and data breathing room. Keep essential text at least 26 units, titles around 52–72, margins around 64. Break long text into lines explicitly. Use simple, meaningful vector diagrams, timelines or comparisons and vary composition to fit the message. Include units and source labels where evidence requires them. Check bounds, overlap, contrast, reading order and XML escaping before submission. No scripts, foreignObject, external links or fonts. Embed local raster images as PNG/JPEG/WebP data URIs.

## Verification and revision

Check the returned pageCount, version and itemIds. Correct a rejected page by number and resubmit. For edits, use work_list/work_inspect to find the existing work and exact version. Preserve the ID and page order. Submit all pages with expectedVersion. Never overwrite a conflicting version, create a duplicate to bypass a conflict, or call a second canvas creation tool. If the existing work is off canvas, report that state. For PowerPoint requests, explain that the PPTX button downloads a presentation with one full-page image per slide. ZIP preserves editable SVG sources. Never claim editable PowerPoint text or shapes.
