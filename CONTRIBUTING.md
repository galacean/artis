# Contributing

[简体中文](./CONTRIBUTING-zh_CN.md) | English

Thanks for contributing to Artis. Please open an issue before making a large or behavior-changing proposal.

## Setup

- Node.js `>=24.0.0`
- pnpm `>=10.0.0`

```bash
pnpm install --frozen-lockfile
```

## Changes and validation

- Keep changes focused and include tests for behavior changes.
- Update package READMEs and site documentation when public APIs, commands, requirements, or release behavior change. For bilingual pages, update both versions and check the links in each language.
- Only contribute media, fonts, icons, and other assets whose source and public-use permissions are clear. Do not include internal material without explicit approval.
- Use Conventional Commits for the PR title and each commit message, for example `fix(canvas): preserve selection after zoom`. CI uses the target branch’s [commitlint configuration](./commitlint.config.mjs). Commitlint’s default exceptions for generated messages apply only to commits.
- Run `pnpm ci:verify` before opening a pull request. See [validation](./docs/developing.md#validation) for focused tests and the separate CI checks that apply to your changes.

## Pull requests

Describe the user-visible change, note compatibility or release implications, and include the validation performed. Keep generated output out of commits unless the relevant documentation workflow requires it.

### CodeRabbit reviews

Once a maintainer grants the [CodeRabbit GitHub App](https://docs.coderabbit.ai/platforms/github-com) access to this repository, [our configuration](./.coderabbit.yaml) enables automatic reviews for non-draft PRs targeting the default branch. Follow-up pushes receive incremental reviews. CodeRabbit does not approve PRs automatically.

We ask CodeRabbit to write summaries, inline findings and suggested fixes in English followed by Simplified Chinese. Both languages stay visible and each comment shows code or patches only once. Chat replies follow the language of the question.

For public API changes, the review covers the affected entry points, compatibility for callers and any migration steps. It also checks whether examples and localized guides match the implementation.

For feedback on a draft, post `@coderabbitai review` in a PR comment. Use `@coderabbitai full review` to request a fresh review of the entire diff. See [review commands](https://docs.coderabbit.ai/guides/commands).
