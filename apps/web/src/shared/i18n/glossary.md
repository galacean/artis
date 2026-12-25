# App localization

`locales/zh-CN.ts` is the typed source of truth. The other thirteen JSON files are bundled resources, loaded one language at a time. English uses `en` for all English regions, including `en-US` and `en-GB`. No translation service is contacted at runtime. Keys name a feature and meaning; changing wording must not rename a key.

Keep Artis, Codex, provider/model IDs, font family names, file formats, code, paths and URLs intact. Native font names are proper names and may intentionally remain Chinese. Translate surrounding labels, accessible names and descriptions. “About” means application information; “completion notification” means a notification after a task, not a model prompt. Risk levels and physical dimensions require separate keys even when the Chinese wording overlaps.

Use complete messages and named interpolation variables. Counts use language-specific plural categories; Arabic has six categories, and Russian and Ukrainian need distinct forms. A grammatical singular/dual may omit the printed count while the call still supplies it. Never translate user titles, messages, model output or artwork when the app language changes.

Static option registries store explicit translation keys. Resolve labels at the rendering boundary; do not use getters or global translated snapshots to preserve old interfaces. Models and services import from `shared/i18n`. React components subscribe with `useLocale` from `shared/i18n/react`; stateful messages use `useDisplayMessage` / `localizedMessage`, and local errors use `LocalizedError`. Model presenters require an explicit translator, and formatting helpers require an explicit locale; use `fixedTranslator(locale)` when caching a presentation. Do not add a locale to Canvas, run or connection keys.

Add source and target messages together, documenting ambiguous wording in this glossary. Run the relevant tests and the web build. Review target-language wording before release.

For development, `?pseudo=1` expands UI messages without adding a public language. Use Arabic for direction checks, and verify both desktop and narrow viewports. Canvas coordinates, code, machine inputs and generated documents keep their independent direction.
