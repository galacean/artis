# Shared documentation data configuration for docs-tools, overridable from the command line.
DOCS_CONFIG ?= site/docs.config.json
TOKEN_ENV_FILE ?= .env

-include $(TOKEN_ENV_FILE)
export YUQUE_EXTERNAL_TOKEN

# Declare that targets in this file are command entry points, not matching disk files.
.PHONY: site-data build-site build-pages version stop-dev

# Sync docs-tools built-in skills to the current repository.
sync-skills:
	pnpm exec galacean-docs skills sync

# Sync local and Yuque manual content according to DOCS_CONFIG.
manual-sync:
	pnpm exec galacean-docs manual sync --config "$(DOCS_CONFIG)"

# Generate API documentation data for packages according to DOCS_CONFIG and TypeDoc settings.
api-docs:
	pnpm exec galacean-docs api generate --config "$(DOCS_CONFIG)"

# Build documentation-site README data from package READMEs according to DOCS_CONFIG.
package-readmes:
	pnpm exec galacean-docs package-readmes build --config "$(DOCS_CONFIG)"

# Build the full-text search index from DOCS_CONFIG, manuals, and API data.
search-index:
	pnpm exec galacean-docs search build --config "$(DOCS_CONFIG)"

# Sync manuals, generate API and package README data, then build the search index.
site-data:
	$(MAKE) manual-sync
	$(MAKE) api-docs
	$(MAKE) package-readmes
	$(MAKE) search-index

# Validate static-page routes and output the route manifest according to DOCS_CONFIG.
static-routes:
	pnpm exec galacean-docs routes build --config "$(DOCS_CONFIG)"

# Generate site data, then build workspace packages, frontend assets, and static routes.
build-site:
	$(MAKE) site-data
	pnpm build
	pnpm --filter site build
	$(MAKE) static-routes

# Build the combined GitHub Pages artifact (website, docs data, and Artis App).
build-pages:
	pnpm build:pages $(if $(PAGES_URL),--url "$(PAGES_URL)")

# Update package version numbers in the repository.
version:
	pnpm build
	pnpm exec update-version

# Run the repository script to stop detected local development services.
stop-dev:
	node scripts/services.mjs down --include-demos
