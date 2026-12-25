# Typography by language and role

Use `var(--ui-font-body)` for reading and controls and `var(--ui-font-heading)` for headings. The pinned design system determines the typeface; sans-serif and serif are both valid. Use coherent size steps, restrained weights, and a readable fallback chain. Avoid arbitrary font overrides for individual headings.

For multiline Chinese, Japanese, and Korean headings, start at line-height 1.3–1.4, including large hero headings. Start CJK body copy around 1.7–1.8. Latin display text may use tighter leading when glyphs and wrapping permit; ordinary Latin body copy generally needs 1.5–1.6. These are starting points to inspect at the target viewport, not guarantees.

Apply tight Latin tracking to Latin text only. Start CJK tracking at zero. Small Latin uppercase labels often need positive tracking, around 0.06–0.1em; do not apply it indiscriminately to CJK. Keep long copy to a comfortable line length and make mobile wrapping intentional. Never shrink essential text just to fit the desktop layout onto mobile.
