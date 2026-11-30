"""ThesisMap on Modal: one always-on container running the Node server, with a persistent volume for
everything the app writes (decision logs, private uploads, research results, fetch cache).

Deploy:   modal deploy deploy/modal_app.py      (GitHub Actions does this on push; see docs/deploy.md)
Needs a Modal secret named "thesismap" with:
  THESISMAP_PASSWORD             required: the password people sign in with (any user name)
  THESISMAP_ANTHROPIC_API_KEY    optional: turns on Claude for matching and the research agents
  RELIABILITY_API_URL / RELIABILITY_API_KEY, S2_API_KEY, GITHUB_TOKEN   optional
"""
import os
import subprocess
from pathlib import Path

import modal

ROOT = Path(__file__).resolve().parent.parent

image = (
    modal.Image.from_registry("node:22-slim", add_python="3.12")
    .add_local_file(ROOT / "package.json", "/app/package.json", copy=True)
    .add_local_file(ROOT / "package-lock.json", "/app/package-lock.json", copy=True)
    .run_commands("cd /app && npm ci --omit=dev")
    .add_local_dir(
        ROOT,
        "/app",
        ignore=["node_modules", ".git", ".github", "data/local", "data/cache", "**/__pycache__", "*.log"],
    )
)



def _variant() -> str:
    """Preview variant: a branch that commits deploy/variant.txt (for example "a") deploys to its own app
    "thesismap-a" with its own volume, at https://<workspace>--thesismap-a-web.modal.run, and leaves the main
    app alone. No file (as on main) means the main app. Read from the checkout at deploy time and from the
    image at run time, so both see the same name."""
    for path in (ROOT / "deploy" / "variant.txt", Path("/app/deploy/variant.txt")):
        try:
            text = path.read_text()
        except OSError:
            continue
        return "".join(c for c in text.strip().lower() if c.isalnum() or c == "-")[:20]
    return ""


VARIANT = _variant()
SUFFIX = f"-{VARIANT}" if VARIANT else ""

state = modal.Volume.from_name(f"thesismap-state{SUFFIX}", create_if_missing=True)
app = modal.App(f"thesismap{SUFFIX}")


@app.function(
    image=image,
    volumes={"/state": state},
    secrets=[modal.Secret.from_name("thesismap")],
    min_containers=0 if VARIANT else 1,   # main app always on, so the demo never waits; previews start on request
    max_containers=1,   # one container: the in-process research queue and file state stay consistent
    cpu=1.0,
    memory=1024,
    timeout=86400,
)
@modal.concurrent(max_inputs=200)
@modal.web_server(port=3000, startup_timeout=90)
def web():
    if not os.environ.get("THESISMAP_PASSWORD"):
        raise RuntimeError("Set THESISMAP_PASSWORD in the Modal secret 'thesismap' before exposing ThesisMap.")
    env = {**os.environ, "PORT": "3000", "THESISMAP_STATE_DIR": "/state"}
    # Claude spend guard per container process (estimated at list prices). "Run research" costs about $1.80
    # per application. Override by adding THESISMAP_SPEND_CAP_USD to the Modal secret.
    env.setdefault("THESISMAP_SPEND_CAP_USD", "25")
    subprocess.Popen(["node", "src/server.js"], cwd="/app", env=env)
