# Artis Connect

[简体中文](./README-zh_CN.md) | English

Artis Connect lets Agent Studio in the browser use an agent you have signed in to on your computer. Run Studio locally or pair with a deployment you trust. A paired site can access local projects and start tasks.

## Get started

Use Node.js 24+, pnpm 10+ and a local agent. Sign in to an agent with file access, such as Codex, to create or edit webpages. Run these commands in the Artis repository root.

```sh
pnpm install --frozen-lockfile
pnpm app:up -- --only connect
```

Keep the terminal open. Check the site address before allowing local network access. Model access still depends on your agent account.

## Pair with a hosted Studio

Open Studio and copy the full pairing command. The stable npm command for the official site is `npx @galacean/artis-connect`. Keep any `@beta` or `@alpha` suffix and the full `--app-url` argument, including quotes. Remote sites require HTTPS.

- For `pnpm app:connect`, install dependencies and run the command from the Artis repository root. It builds missing packages on demand without a global link.
- Run an `npx` command from any directory with Node.js 24+ and a signed-in agent. Use an empty directory if your project has an older Connect dependency. See the [connection guide](https://github.com/galacean/artis/blob/HEAD/site/content/manual/en/artis-connect.md) for setup, storage and migration.

If you have Node.js 24+ and `npm -v` works but `npx` is unavailable, replace only the leading `npx` with `npm exec --`. Keep any version tag and options. The first command connects to the official site. For a self-hosted site, replace the example URL in the second command with your App URL.

```sh
npm exec -- @galacean/artis-connect
npm exec -- @galacean/artis-connect --app-url https://example.com/app/
```

A public site requires confirmation for a new pairing. If the browser does not open, use the private link printed in the terminal. Each link works once and expires after five minutes. Run the command again for a fresh link.

## Project storage and disconnection

- The standalone CLI defaults to your operating system’s user data directory. The `app:up` command above uses `.aa/connect-demo/` in the repository. Check **Project data directory** in the terminal output and reuse the same `--data-dir` to reopen projects.
- Projects are stored locally. Your agent may send prompts and relevant file contents to its model provider during a task.
- Running the command again for the same site and directory reuses the service. Press Ctrl+C in the original terminal to stop it. Saved projects remain available. Browser access expires after eight hours by default or when the service stops.

### If Connect cannot open your data

When Connect recognizes a supported pre-release store, the terminal shows its path and project count. Enter `y` to move the old data to a backup beside that directory and start fresh. The terminal prints the backup path. Old projects stay in the backup. Press Enter or Ctrl+C to cancel and keep the original data in place.

With `--json` or a non-interactive terminal, Connect never confirms a backup. To try Artis separately, append `--data-dir "./artis-new"` and choose a new, empty folder. For an unknown data version, check for an update or use the version that created the data. Keep backups private because they may contain credentials.

## Options

| Option | Purpose |
| --- | --- |
| `--app-url <url>` | Pair with this App page. Defaults to `https://galacean.github.io/artis/app/` |
| `--data-dir <dir>` | Choose a local project data directory |
| `--port <number>` | Choose a service port. The default is automatic |
| `--no-open` | Print the pairing link without opening a browser |
| `--json` | Print startup events as JSON |
| `--help`, `--version` | Show help or the CLI version |
