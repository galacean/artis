# Publishing Artis packages to npm

[简体中文](publish-guide-zh_CN.md) | English

Use Node.js 24+ and pnpm 10 from the repository root. To preview the next beta release, build the workspace first.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm check:connect-package --all-packages
pnpm run publish:dry-run --tag beta
```

The preview queries npm, runs the release hooks for eligible new versions and packs them locally. It never uploads a package or changes a dist-tag. After a successful run, read `publishedPackages` in `pnpm-publish-summary.json` at the repository root. Each preview replaces this local report. Versions already on npm are skipped.

The package check opens every local archive, including versions already on npm. It checks both READMEs, the license, entry points and dependencies. It also installs Connect outside the repository, pairs it with a fresh data directory and downloads the initial projects from the URLs in the bundled example catalog. This step requires network access.

After publishing Connect, run `npx @galacean/artis-connect@latest --version` outside the checkout. Use `@beta` for a beta-only release. Set `ARTIS_CONNECT_TAG` to the verified npm tag (`latest`, `beta` or `alpha`) for the [Pages build](../site/README.md#deploy-and-check-the-live-site), rebuild and test the full pairing command. Leaving it unset offers the repository command `pnpm app:connect`.

## Select packages and versions

Run `pnpm run publish:list` in the repository root to inspect the [release groups](../scripts/release-packages.mjs) without contacting npm or uploading files.

| Group | Packages under `@galacean/` |
| --- | --- |
| `canvas-sdk` | artis, artis-agent-sdk, export-media |
| `design-sdk` | design-system, design-system-ui, ppt-editor |
| `document-sdk` | artis-document-renderers |
| `app-service-sdk` | artis-app-protocol, artis-app-client, artis-app-server, artis-workspace, artis-plugins |
| `cli` | artis-connect |

Use `--group cli` for Connect alone or `--filter '@galacean/artis-connect...'` to include its workspace runtime dependencies. Use either a group or one or more exact package filters. Group selection does not add dependencies from other groups.

Connect bundles the daemon. The OpenSandbox adapter ships with the backend and the service manager runs from source. These workspaces, the root, site, two demos, Studio Web and backend application have `private: true`. Register a new public package in the list or mark it private. `pnpm publish:list` validates the list and production dependencies. [Deploy the website](../site/README.md#github-pages) separately.

1. Run `pnpm exec update-version --dry-run` to list packages eligible for version changes. This includes packages whose current versions are already published.
2. Check the current tags with `npm view @galacean/artis dist-tags --registry=https://registry.npmjs.org`. Substitute the target name and check `versions --json` as needed.
3. Run `make version` and select the packages that will share one new version, such as `1.0.0-beta.3`. Repeat for product lines with different versions. The selection updates manifests only. The publish command determines the release scope.
4. Review the changes and dependent packages. Use `workspace:*` for internal dependencies. pnpm replaces it with the exact local version when packing. Bump Connect when its bundled daemon changes or when it needs a newer App Server. Already published versions keep their old dependencies.

**Set the version and the npm dist-tag separately.** Passing `--tag beta` does not append `-beta.3` to the version. If the preview includes unexpected packages or versions, narrow the scope or adjust versions. A dry run does not verify publishing permissions.

## Check the release

Run the [CI checks](developing.md#validation) before publishing. Packages rebuild before release. For `@galacean/artis`, `verify:release` also checks package boundaries, tarball consumers and browser behavior. For a CLI-only installation check, run `pnpm check:connect-package`.

```sh
# Only the CLI, once the required runtime versions are on npm
pnpm run publish:dry-run --tag beta --filter @galacean/artis-connect

# The CLI and its public workspace runtime dependencies
pnpm run publish:dry-run --tag beta --filter '@galacean/artis-connect...'
```

For the first Connect release, confirm each exact runtime dependency is on npm or listed earlier in the preview than its consumer.

## Publish and verify

Review the version commit and check account permissions with `npm whoami --registry=https://registry.npmjs.org`. The preview, alpha and beta scripts skip Git checks. Stable releases keep them. The following commands upload to the public npm registry. Reuse the preview scope.

| Target | Command |
| --- | --- |
| All pending versions under alpha | `pnpm run publish:alpha` |
| All pending versions under beta | `pnpm run publish:beta` |
| All pending versions under latest | `pnpm run publish` |
| Connect only under beta | `pnpm run publish:beta --filter @galacean/artis-connect` |

After publishing, verify the version with `npm view @galacean/artis-connect@beta version --registry=https://registry.npmjs.org`. Outside the checkout, run `npx @galacean/artis-connect@beta --version` and check [Connect pairing](app-service-integration.md#connect-pairing). If a release stops midway, check which versions and tags succeeded and preview the same scope again. npm cannot overwrite a published version.
