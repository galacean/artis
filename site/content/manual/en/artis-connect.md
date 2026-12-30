# Connect a local agent with Artis Connect

A paired Studio site can read local projects and start tasks. Pair only with sites you trust. Projects and files stay on your computer. Your agent may send prompts and relevant files to its model provider and use your account quota.

## First connection

1. Run `node -v` to check that you have Node.js 24 or later. If you use nvm, run `nvm use 24`. Check that your agent is signed in and available in that terminal.
2. Open Artis App and select **Copy command**. The official site uses `npx @galacean/artis-connect` for the stable npm release. Keep any `@beta` or `@alpha` suffix and the full `--app-url` argument, including quotes, to use the intended channel and site.
3. Use the table below to decide where to run the command. Leave the terminal open. Verify the site address in the new tab before allowing local network access.

| Command begins with | Where to run it |
| --- | --- |
| `pnpm app:connect` | Run from the Artis repository root with pnpm 10+. Run `pnpm install --frozen-lockfile` once before first use. The command builds missing packages on demand. No global link is required. |
| `npx` | Run from any directory. You can use Artis without cloning the repository or installing it globally. On first use, check the package name before accepting the npm download prompt. |

If the current project has an older Connect dependency, run from an empty directory or use `npx @galacean/artis-connect@latest` for the stable release. Keep `--app-url` for a custom deployment.

### Connect without npx · `npx: command not found`

If `node -v` shows version 24 or later and `npm -v` prints a version, replace just the initial `npx` in the copied command with `npm exec --`. For the official stable release, run the following command.

```sh
npm exec -- @galacean/artis-connect
```

Keep the double dash `--` so npm passes the arguments to Connect. For a preview release or a self-hosted site, keep the version tag, `--app-url` and the full address with any quotes.

If Node.js is too old or npm is missing, [install Node.js 24 or later](https://nodejs.org/en/download), reopen the terminal and run `node -v` and `npx --version`.

## Verify a real edit

The scripted conversation and sample canvas stay on the homepage. The demo button opens Studio, where you can write your own request.

In a new project, attach an image and ask your agent to “Use the attachment as the main image on the canvas and add a green heading that says Spring.” Reload the page and check that you can still move the image and heading separately.

To test [approval](../agent-proposals/), attach an image and ask the agent to “Replace the main image with the attachment and keep its position and rotation.” Approving should change the image and preserve the layer count. Rejecting should keep the original.

## Store, back up and move projects

Connect creates its data directory on first launch. Look for `Project data directory` in the terminal to see the actual path. The `--data-dir` option takes precedence over `ARTIS_CONNECT_DATA_DIR`. When both are unset, the standalone CLI uses these locations.

- macOS · `~/Library/Application Support/Artis`
- Windows · `%LOCALAPPDATA%\Artis`
- Linux · `$XDG_DATA_HOME/artis`

On Linux, `~/.local/share/artis` is the default when `XDG_DATA_HOME` is unset. Clearing the npm cache leaves projects in the default directory intact.

Before copying data, press Ctrl+C in the terminal that started Connect and wait for it to stop. Copy the entire data directory to a secure location. To restore or move projects, copy the backup into a new directory and append `--data-dir "/path/to/restored-copy"` to the original command using the new path. Keep the original until you have verified the projects and assets.

### If Connect cannot open your data

When Connect recognizes a supported pre-release store, the terminal shows its path and project count. Enter `y` to move the old data to a backup beside that directory and start fresh. The terminal prints the backup path. Old projects stay in the backup. Press Enter or Ctrl+C to cancel and keep the original data in place.

With `--json` or a non-interactive terminal, Connect never confirms a backup. To try Artis separately, append `--data-dir "./artis-new"` and choose a new, empty folder. For an unknown data version, check for an update or use the version that created the data. Keep backups private because they may contain credentials.

## Disconnect and reconnect

- If **projects are missing**, check `Project data directory` in the terminal and reuse the same `--data-dir`. Pressing Ctrl+C in the original terminal stops the service and preserves saved projects.
- If **the browser does not open**, use the private link printed in the terminal. It works once and expires in five minutes. Browser access lasts eight hours by default and ends when the service stops. Run the command again for a fresh link.
- If **your agent is missing**, check installation and sign-in, then run detection again in **Settings → Models and providers**.
