# Artis documentation site

[简体中文](./README-zh_CN.md) | English

This site serves the multilingual Artis manuals, API reference and search. Read the [English manual](content/manual/en/index.md) or preview the site locally.

## Local preview

Use Node.js 24+, pnpm 10+ and Make. Run these commands in the repository root, then open the [local site](http://localhost:8000/).

```sh
pnpm install --frozen-lockfile
make site-data
pnpm dev:site
```

## Update content

| Content | Source | Refresh preview data |
| --- | --- | --- |
| Manuals | `site/content/manual/<locale>/` | `make manual-sync` |
| Package guides | Each package's README | `make package-readmes` |
| API reference | Exported types and comments | `make api-docs` |

Run `make search-index` to refresh search after updating content. `make site-data` runs all these steps. Edit the sources because the next build replaces generated files under `site/data/`.

The [documentation configuration](docs.config.json) selects API versions. A first build may need access to matching Git tags. If a tag is unreachable, restore a complete API snapshot under `site/data/api/`. See [documentation data](../docs/developing.md#documentation-data).

## Deployment

Use the [GitHub Pages build](#github-pages) to deploy the full multilingual site, documentation data and Studio together.

By default, the site loads documentation data from `data/` under its base path. For example, a site at `/artis/` loads data from `/artis/data/`. Set `SITE_BASE_PATH` for the site path and `VITE_SITE_ORIGIN` for canonical URLs.

To host data separately, publish `site/dist/` to the site host and `site/data/` to the data host. Set `dataBaseUrls.production` in `docs.config.json` to the URL prefix before `data/`. A nonblank `VITE_SITE_DATA_BASE_URL` overrides this setting. Blank values are ignored.

## GitHub Pages

Use `pnpm build:pages` for the full multilingual site. It exceeds the 10,000-route limit of `make build-site`. Pages serves the website, documentation data and Studio together. After pairing, the browser sends project requests directly to the user's local App Service. Projects, agent processes and model credentials stay on that computer.

### Build and preview

From the repository root, use the same deployment URL for the build, local preview and [browser checks](../docs/app-service-integration.md#pages-builds). Replace the example URL with your fork or custom domain, including any subpath.

```sh
pnpm build:pages --url https://galacean.github.io/artis/
pnpm preview:pages --url https://galacean.github.io/artis/
```

Open the local address printed by the preview server. For the example above, check these paths.

| Destination | Path |
| --- | --- |
| Landing pages and manuals | `/artis/zh-CN/`, `/artis/en/` and their `manual/` subdirectories |
| Documentation data | `/artis/data/` |
| Studio and a saved project | `/artis/app/` and `/artis/app/?project=<id>` |
| Session trace | `/artis/app/session-trace.html` |

Studio handles language inside the App. A project link keeps the ID in the query string so a refresh loads the same `app/index.html`.

[The build script](../scripts/build-pages.mjs) assembles one `.pages/` directory. It generates manuals, API references, package READMEs and search indexes from the checkout using a temporary configuration, so this build needs neither historical Git tags nor a documentation CDN. [The route generator](../scripts/pages-routes.mjs) uses internal docs-tools APIs and enforces size and route limits. Check it when upgrading docs-tools.

The URL sets `SITE_BASE_PATH` for the website and `ARTIS_APP_BASE_PATH` for Studio. The build overrides local `VITE_ARTIS_APP_URL` and `VITE_SITE_DATA_BASE_URL` values and sets `VITE_ARTIS_CONNECT_REQUIRED=true` so Studio waits for pairing before accessing projects.

### Use a separate documentation CDN

Pages defaults to `data/` under the deployment path, independently of the standalone production CDN. To use translated data, set the GitHub Actions repository variable `ARTIS_PAGES_DATA_BASE_URL` and rebuild. You can also test locally.

```sh
ARTIS_PAGES_DATA_BASE_URL=https://cdn.example.com/artis/ pnpm build:pages --url https://galacean.github.io/artis/
```

This example loads `https://cdn.example.com/artis/data/api/manifest.json`. The prefix also applies to manuals, package READMEs and search indexes. Enable cross-origin reads on the CDN and publish a complete dataset matching the packages, versions and routes in this build. API translations live outside Git. Apply them and rebuild the search index before publishing. Clear the variable and rebuild to use the bundled data again.

### Deploy and check the live site

The default build shows `pnpm app:connect` for testing from a checkout with dependencies installed. It needs no global link. Once Connect is published, set the GitHub Actions repository variable `ARTIS_CONNECT_TAG` to `latest`, `beta` or `alpha` and rebuild. Clear the variable and rebuild to return to the repository command.

To preview a release locally, run `export ARTIS_CONNECT_TAG=latest` before building and running acceptance checks. The page displays `npx @galacean/artis-connect@latest` with the current App address. The same build keeps the command prefix across domains, ports and localhost. Publishing an npm package alone does not change an existing site.

In the target GitHub repository, select **Settings → Pages → Source → GitHub Actions** and allow deployments from `main`. If development happens elsewhere, sync the chosen revision to GitHub first. Push to `main` to publish automatically, or select **Deploy Artis website and App** in Actions and run it manually on `main`.

The [deployment workflow](../.github/workflows/deploy-site.yml) gets the site URL and calls [CI](../.github/workflows/ci.yml) once. CI builds and tests the project with Node.js 24, reuses the built packages to generate the website and App, and checks navigation and CLI pairing in a browser. Once the checks pass, the deploy job publishes that same `.pages` artifact. Only the deploy job has Pages write access. Publish the CLI separately.

1. Open Studio over HTTPS. Check that the pairing command uses the full App URL, including `/app/`. For a custom deployment, pass that URL to [Connect](../apps/connect/README.md) with `--app-url`.
2. Check local network permission denial, retry and approval. The App should offer pairing again after a disconnect or expired invitation. See [local CLI setup](../docs/developing.md#test-connect-locally) and [pairing permissions](../docs/app-services.md#connect-pairing-and-authorization).
3. Refresh a saved project, open the session trace, check collaboration and event streams, and load an image, an HTML document and a PDF.

Repositories under `galacean.github.io` share an origin and browser storage. Use a dedicated domain when the deployment needs its own origin.
