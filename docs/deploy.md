# Hosting on Modal

ThesisMap runs on Modal as one always-on container (`deploy/modal_app.py`): the Node server behind Modal's HTTPS URL, with a persistent volume `thesismap-state` for everything the app writes (decision logs, private uploads, research results, fetch cache). The committed data (opportunities, research, library) ships in the image.

GitHub Actions deploys it (`.github/workflows/deploy-modal.yml`) on every push to `ccr-e2e99024-aueulw` or `main`, and on demand. Deploying from GitHub rather than from a Claude Code cloud session is deliberate: the cloud container's proxy cannot carry Modal's gRPC traffic.

## One-time setup (about 5 minutes)

1. **Modal token for GitHub.** In Modal: Settings → API Tokens → New token. In GitHub: the ThesisMap repository → Settings → Secrets and variables → Actions → New repository secret. Add two secrets: `MODAL_TOKEN_ID` and `MODAL_TOKEN_SECRET`.
2. **App secrets in Modal.** In Modal: Secrets → Create new secret → Custom. Name it exactly `thesismap` and add:
   - `THESISMAP_PASSWORD`: the password people will sign in with (any user name works). Required: the app refuses to start without it.
   - `THESISMAP_ANTHROPIC_API_KEY`: the Claude key. Optional, but needed for the Claude-powered steps.
   - Optional later: `RELIABILITY_API_URL`, `RELIABILITY_API_KEY`, `S2_API_KEY`, `GITHUB_TOKEN`.
3. **Deploy.** GitHub → Actions → "Deploy to Modal" → Run workflow (branch `ccr-e2e99024-aueulw`). The log ends with the app's URL, of the form `https://<your-workspace>--thesismap-web.modal.run`. Later pushes redeploy automatically.

Keys never pass through the repository or a chat: Modal holds the app secrets, GitHub holds only the Modal deploy token.

## Using it

- Open the URL; the browser asks for a user name (anything) and the password.
- Integration endpoints (`/api/v1/*`) use the same password (HTTP Basic auth).
- Decision logs and uploads persist across restarts and redeploys in the `thesismap-state` volume. Export them from the Decision log view.
- To refresh opportunity data, run `npm run ingest` locally or in a Claude Code session and push; the redeploy picks it up. Research runs started from the "Run research" button are stored in the volume.

## Cost

`min_containers=1` keeps one container (1 CPU, 1 GiB) running so the demo never waits for a cold start. That is a small, continuous charge; check Modal's pricing page for the current rate. After the demo, set `min_containers=0` in `deploy/modal_app.py` and push: the app then starts on the first request (a few seconds) and costs nothing when idle. Claude API usage is billed separately by Anthropic.

## Changing the password or keys

Edit the `thesismap` secret in Modal, then re-run the workflow (or run `modal app stop thesismap` and redeploy) so the container restarts with the new values.
