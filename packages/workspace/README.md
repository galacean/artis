# @galacean/artis-workspace

[简体中文](./README-zh_CN.md) | English

Describe files produced by an agent as Artis works and check that the declarations match the files. [Studio](../../apps/web/README.md) prepares workspaces for you when you use the App.

## Check your first work

Use Node.js 24+ and pnpm 10+. Install the repository dependencies, then run these commands from the repository root. Choose a new directory because initialization writes agent instructions.

```sh
pnpm --filter @galacean/artis-workspace... build
node packages/workspace/bin/artis-workspace init --root ./creative-project
```

Save the following line as `creative-project/works/welcome.tsx`, then run the check from the repository root.

```tsx
export default <Text id="welcome" text="Hello Artis" />
```

```sh
node packages/workspace/bin/artis-workspace build --root ./creative-project
```

Look for `workId` set to `welcome` and `status` set to `ready`. If the result is `invalid`, use `diagnostics` to correct the declaration or add missing files. The offline check validates local files. An Artis service must save the work to a project before it appears on the canvas.

## Deliver a static web project

Use `src` and `root` for plain HTML. For a React or Vue project that builds a static page, put the source, assets, configuration and lockfile under `output/tour/`. Reserve `dist/` for generated files. Declare both directories in `works/tour.tsx`.

```tsx
export default <Document
  id="tour"
  sourceRoot="output/tour"
  root="output/tour/dist"
  src="output/tour/dist/index.html"
/>;
```

Install the dependencies in the project directory. Configure relative asset URLs (for Vite, use `base: './'`). Run these commands at the workspace root.

```sh
artis-workspace build-work tour
artis-workspace check
```

The first command runs `npm run build` by default. Use `artis-workspace build-work tour -- npm run site` for a custom command. Review scripts first. Builds run in a temporary copy with access to the project's installed dependencies. No packages are installed automatically. Rebuild after each source change and confirm the host save receipt. Failed builds leave the last saved page available.

Keep hand-written files outside `dist/` and leave `artis-build.json` to the tool. After restoring a project, run `npm ci` there if needed. See `artis-workspace help projects`.

## Package a custom Viewer

Use `artis-workspace pack-viewer` to build an installable plugin locally. Assign `window.renderViewer` in the entry script and install browser dependencies locally. In `contributes.renderers`, omit the `script` field for exactly one renderer. Keep the matching `sample`.

```sh
artis-workspace pack-viewer --entry viewer.js --manifest manifest.json --out reader.artis-plugin.json
```

No running service is required. The command bundles the entry and its dependencies into one script and checks the package format and 8 MiB limit. Relative paths use the current directory or `--root`. Install the output in Studio under Settings → Plugins.

## Reference files

For example, place a video and its cover image in `output/clip/` and save this declaration in `works/clip.tsx`.

```tsx
export default <Video id="clip" src="output/clip/video.mp4" poster="output/clip/cover.png" />
```

- Use one self-closing tag with static string attributes per `works/*.tsx` file. Match the `id` to the filename without its extension. The tool parses the declaration without executing JavaScript.
- Choose `Image`, `Video`, `Audio`, `Document` or `Text`. Paths are relative to the workspace root. Inputs go in `references/`, outputs in `output/` and temporary materials in `scratch/`.
- You can update a referenced file in place. The canvas keeps the position, grouping and card size when the content changes.

<a id="项目指令和命令行工具"></a>

## Project instructions and CLI

Artis updates the generated `AGENTS.md` file. Install a reusable Skill under Settings → Plugins. Local changes to managed instructions are overwritten. Store your work and temporary materials outside `.artis/`.

If the service puts `artis-workspace` on your path, run these commands in the workspace root.

| Task | Command |
| --- | --- |
| Check syntax or diagnostics | `artis-workspace help components` or `artis-workspace help diagnostics` |
| Inspect available plugin types and examples | `artis-workspace help plugins` or `artis-workspace help plugins slides` |
| Inspect inputs or works | `artis-workspace context --inputs` or `artis-workspace context --works` |
| Validate edits | `artis-workspace check` prefers the running service. `artis-workspace build` works offline |
| Review conflicting changes | `artis-workspace conflicts --file output/page.html` |
| Submit a merged file | `artis-workspace resolve --review <reviewId> --from scratch/merged.html` using the ID from the review |

`artis-workspace --version` prints the CLI and protocol versions. See [version compatibility and recovery](../../docs/agent-workspaces.md#workspace-protocol-compatibility) when updating a container image.

Use `Document` for ordinary files. Set `type` on `Document` to a registered value such as `slides.deck` for a collection such as an ordered SVG deck. The `slides_publish` tool writes its own declaration. See [workspace contracts](../../docs/agent-workspaces.md).
