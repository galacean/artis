# Connect a local agent with Artis Connect

A paired Studio site can read local projects and start tasks. Pair only with sites you trust. Projects and files stay on your computer. Your agent may send prompts and relevant files to its model provider and use your account quota.

## First connection

1. Run `node -v` to check that you have Node.js 24 or later. If you use nvm, run `nvm use 24`. Check that your agent is signed in and available in that terminal.
2. Open Artis App on the site and select **Copy command**. Keep the full address and quotes after `--app-url`. The page supplies the deploymentpath and port.
3. Use the table below to decide where to run the command. Leave the terminal open. Verify the site address in the new tab before allowing local network access.

| Command begins with | Where to run it |
| --- | --- |
| `pnpm app:connect` | Run from the Artis repository root with pnpm 10+. Run `pnpm install --frozen-lockfile` once before first use. The command builds missing packages on demand. No global link is required. |
| `npx` | Run the full command from any directory. npx fetches the published version selected by the site. You do not need the repository. |

The same build uses the same command prefix on localhost and on HTTPS sites. To reconnect, copy the command from the current pairing page. If you previously specified `--data-dir`, append the same option and directory.

## Verify a real edit

The scripted conversation and sample canvas stay on the homepage. The demo button opens Studio, where you can write your own request.

In a new project, attach an image and ask your agent to “Use the attachment as the main image on the canvas and add a green heading that says Spring.” Reload the page and check that you can still move the image and heading separately.

To test [approval](../agent-proposals/), attach an image and ask the agent to “Replace the main image with the attachment and keep its position and rotation.” Approving should change the image and preserve the layer count. Rejecting should keep the original.

## Disconnect and reconnect

- If **projects are missing**, check `Project data directory` in the terminal and reuse the same `--data-dir`. Pressing Ctrl+C in the original terminal stops the service and preserves saved projects.
- If **the browser does not open**, use the private link printed in the terminal. It works once and expires in five minutes. Browser access lasts eight hours by default and ends when the service stops. Run the command again for a fresh link.
- If **your agent is missing**, check installation and sign-in, then run detection again in **Settings → Models and providers**.
