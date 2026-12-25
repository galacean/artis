---
name: create-artis-plugin
description: Create or revise a downloadable Artis plugin for a reusable Agent workflow, sandboxed document reader, or a workflow with its own canvas preview. Use when asked to build an installable extension.
metadata:
  references:
    - references/skill-only.json
    - references/renderer-only.json
    - references/combined.json
---

For a one-off artifact, make the artifact directly. For a reusable extension, read the closest complete example with skill_reference.

- [Workflow](references/skill-only.json) — give a specific trigger, inputs, decisions and expected output. Instructions are plain text. Preserve user constraints.
- [File reader](references/renderer-only.json) — bundle a single classic browser script assigning window.renderViewer = (root, file, config) => { ... }. It receives name, mediaType and bytes (Uint8Array) from one entry file and the plugin’s resolved preferences as the third argument. Decode text with TextDecoder, use textContent for untrusted strings and show invalid input clearly. No parent access, network, imports, external assets, secrets or host controls.
- [Workflow with preview](references/combined.json) — agree on one file format and a sample input. Declare the entry MIME in mediaTypes. In the workflow use a Document with type="user-PLUGINID.RENDERERID" using the exact package and renderer IDs. Check that the sample output decodes in the reader. Ordinary files keep their own default reader.

Use apiVersion 1, lowercase kebab IDs (up to 28 characters each), name, version, description and contributes. Include skills, renderers or both. A package is at most 8 MiB. Omit empty arrays if desired. Never add tools, editor code or permissions.

When a workflow benefits from per-request choices, follow [the meeting actions example](references/skill-only.json). Add one optional contributes.composerMode with label, skill (the exact local ID of one bundled skill), optional placeholder, icon and controls. Leave it out for a plain reader or a workflow without a dedicated mode. The host assigns the mode ID user-PLUGINID. Never include React code or request tool grants.

- Use up to eight controls. Reference an agent-readable project or service setting with {"configKey":"format"}. Do not reference user settings, private settings or strings.
- For a choice that lasts one request, supply key, title, type and default directly. Use boolean, number with optional min, max and step, or select with distinct string values and labels. Do not reuse a key or shadow a config key.
- A select may include icons in option order, one per option. Allowed icons for modes and choices are appstore, picture, video, audio, swatchbook, code, sliders, bulb, tool, desktop and smartphone. Localize with labelKey, placeholderKey, titleKey and plugin locales.
- In the skill instructions explain each parameter under pluginPreferences["user-PLUGINID"]. Explicit requests take precedence over this turn's choices, then settings and defaults. Give a test prompt, a control to change and an observable expected result.

For configurable plugins, read [the combined example](references/combined.json). Put one optional config object at package level, keyed by short camelCase identifiers. Each field needs a title, scope, type and default. Use boolean, string, number (optional min, max, step) or select (options as an array of {label, value} string pairs). No functions, credentials or private data in settings. Declare only preferences the user really needs.

- user controls personal viewing preferences in the current browser. Never mark it agent-readable.
- Use project for defaults that can vary by project. Home sets the service default, and each project can override or inherit it. Use service for values shared across projects without a project override.
- For creation defaults set agent to true on the relevant project or service field. Tell the packaged Skill to read .artis/context/plugins/user-PLUGINID.json with the exact plugin ID at the start of the task, then use its settings object unless the user asks otherwise. Bake creation values into each new work. Preserve existing work when a default changes.
- Read viewer preferences from the frozen config argument, including false and zero values. Do not build a second settings panel inside the reader. Preview checks use declared defaults.

For multilingual plugins use a top-level locales map keyed by language tag, with flat plain-text message dictionaries. Keep the original name, description, field title and choice label as fallbacks. Use nameKey on the package or a renderer, descriptionKey on the package or field, titleKey on fields and labelKey on select options. Match the exact locale, then the base language, then the original text. Keep config keys, stored values, IDs and Skill instructions stable across languages. The optional fourth argument of window.renderViewer is {locale, messages}. Use textContent and a literal fallback for messages that may be missing. See references/combined.json.

Every renderer requires a small synthetic sample object with name, matching mediaType and either text (a string) or base64 (binary data), up to 256 KiB. Include a valid sample of the actual format. Never use private files. The open canvas runs each script in an isolated frame with the sample. Return from renderViewer after the first visible content is ready. Use one self-contained file for multi-frame content and embed all frames. Do not reference sibling paths.

For a reader with local modules, use `artis-workspace pack-viewer --entry viewer.js --manifest manifest.json --out reader.artis-plugin.json` when the CLI and files are available. Omit only the target renderer’s script in the input manifest and keep its sample. Use the complete generated JSON object for publication. Simple inline readers need no build step.

Call extension_package with the complete object in package. For revisions include the exact expectedVersion from work_inspect. Fix validation errors before reporting success. The host checks the manifest and dependencies, then publishes one inert .artis-plugin.json attachment. Static checks cannot guarantee rendering for every input.

After the receipt, give a trial prompt or file and expected result. Point to Install plugin on the chat work result or canvas card. The user reviews the instructions and file access and chooses Install only or Install and enable. Activation affects everyone on the service, starting with the next agent run. Download is optional for sharing or installation on another service. Use Settings → Plugins for files or URLs. For an ordinary file, select the reader from Open with. Never install or activate a package on the user's behalf.
