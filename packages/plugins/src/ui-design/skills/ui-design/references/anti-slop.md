# Purposeful UI composition

Read before `plan_page`. Start with the user's primary task, audience, content, and pinned design-system roles. User requirements and brand choices take precedence over these defaults. A deliberate purple palette, gradient, sans-serif heading, symmetric layout, or familiar component is valid when it serves that direction.

- Plan the information architecture around the task. A dashboard needs meaningful status and next actions; a storefront needs product evidence and purchase details; a marketing page needs a specific promise and supporting evidence. Do not automatically emit Hero → Features → Pricing → FAQ → CTA for every brief.
- Make one business-specific composition choice: a real product comparison, a useful workflow preview, an editorial hierarchy, or a domain-specific interaction. Avoid adding decoration or unusual geometry solely to seem distinctive.
- Use pinned `--ui-*` tokens for color and typography roles. Extra colors can serve charts, imagery, or semantic states; do not replace the whole brand palette with arbitrary literals. Use the supplied heading font, including when it is sans-serif.
- Write concrete, brief-derived copy and action labels. Replace lorem ipsum, numbered generic features, and empty promises with useful content or omit the section. Intentional examples and sample data must be clearly labelled.
- Keep user-supplied metrics, testimonials, customers, and claims attributable to their source. Never invent social proof or performance numbers to make a layout look finished. Unknown values may be shown as clearly labelled illustrative data or omitted.
- Prefer supplied assets and domain-appropriate icons. Emoji can be valid content or an explicit brand choice; do not scatter them as interchangeable feature decoration.
- Keep a clear entry point, subordinate secondary actions, and vary density where the content benefits. Familiar patterns support usability; distinctiveness should come from the product's content and use.

Before completing HTML, inspect the accumulated draft for repeated sections, generic copy, token overrides, image alternatives, and unlabeled controls. The host's advisory source report supplies evidence and suggestions; it cannot establish that a claim is true, or that a page looks good. An empty findings list is not a visual quality score.
