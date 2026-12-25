# App Service review

Pick a user action affected by the diff. Trace it from the caller to the host, then check the response or event the user sees. Focus on the rows that apply.

| Change | What to check |
| --- | --- |
| Web connection | Trace `createAppTransport` in `service-connection.ts`. Check the order of host injection, saved Connect session, development URL, configured URL and current origin. Look for helpers that assume a fixed local port. |
| Requests and resources | `AppClient` defines routes. `AppTransport` applies the service prefix, credentials and token. Follow retries, uploads and event streams too. Embedded images, videos and frames use scoped read URLs. |
| API contract | Compare request fields, responses, events and errors in `app-protocol`, `app-client` and the handler in `app-server`. Check how the caller handles an expired grant. |
| Host dependencies | Connect starts or reuses the daemon. Follow imports and registrations to check that shared packages can run without it. The host supplies the agent runtime and workspace provider. Both must operate on the same workspace, including in OpenSandbox. |
| Optional features | Keep shared project behavior in App Server, local execution in the host adapter and optional workflows in plugins. Check what the UI offers when a host lacks a capability or a plugin is disabled. |

## Listing projects after pairing

A helper calling `fetch(path)` can pass lint when another file supplies the path. Trace its value. If it resolves to `/v1/projects`, the browser sends the request to the static Pages site and bypasses the paired service. Compare the request with `client.getProjects()`. A site asset can legitimately use the website origin.

## Evidence to look for

- For connection selection and authorization, inspect `service-connection.test.ts` and `transport.test.ts`. Check whether a mock bypasses the code under review.
- For deployment changes, inspect the relevant scenario under `tests/acceptance/`. Use `connect.mjs` for pairing and reconnects, `pages.mjs` for a site hosted under a subpath, or `document-http.mjs` for proxy prefixes and resource grants.
- Keep the review read-only. Distinguish scenarios inspected from tests actually run. For each finding, identify the deployment mode, user action and failure. Cite the call site and the code that explains the result.
