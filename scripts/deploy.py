#!/usr/bin/env python3
"""Deploy this checkout (fork-local, see docs/FORK.md). Standard library only.

Run by the shared post-merge hook on main (mcp-utils/precommit/hooks/post-merge), or by hand.
Installs the exact Python packages in requirements.lock, then stops the running MCP server;
mcp-compat (which Claude Desktop talks to) starts the new code on the next tool call. The
JavaScript needs no step: build/index.js is committed and holds its dependencies.

`--lock` rewrites requirements.lock from upstream's requirements.txt and installs nothing.
"""

import os
import shutil
import signal
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SERVER = ROOT / "build" / "index.js"
VENV = ROOT / "venv"
PYTHON = VENV / "bin" / "python3"
REQUIREMENTS = ROOT / "requirements.txt"
LOCK = ROOT / "requirements.lock"
PYTHON_VERSION = "3.13"


def server_pids(ps_output: str) -> list[int]:
    """PIDs of this checkout's MCP server in `ps -axo pid=,args=` output, never the mcp-compat
    proxy in front of it, whose arguments also hold the server's path."""
    pids = []
    for line in ps_output.splitlines():
        pid, _, args = line.strip().partition(" ")
        if args.strip().endswith(f" {SERVER}") and "compat/cli.js" not in args:
            pids.append(int(pid))
    return pids


def uv(*args: str) -> None:
    subprocess.run(["uv", *args], cwd=ROOT, check=True)


def main() -> None:
    if not PYTHON.exists():
        uv("venv", "-q", "--python", PYTHON_VERSION, str(VENV))
    if "--lock" in sys.argv[1:]:
        # Resolved for this Mac: osxphotos picks some packages by macOS version, and
        # `--python-platform macos` assumes an old one (it leaves out Metal, and the import fails).
        command = ("--custom-compile-command", "python3 scripts/deploy.py --lock")
        uv(
            "pip",
            "compile",
            REQUIREMENTS.name,
            "--generate-hashes",
            "-q",
            "--python",
            str(PYTHON),
            *command,
            "-o",
            LOCK.name,
        )
        return
    uv("pip", "sync", "-q", "--require-hashes", "--python", str(PYTHON), LOCK.name)
    subprocess.run([PYTHON, "-c", "import osxphotos, photoscript"], check=True)
    # Upstream's own marker for "these packages are installed", so its setup never runs pip.
    shutil.copyfile(REQUIREMENTS, VENV / ".deps-ok")
    ps = subprocess.run(["ps", "-axo", "pid=,args="], capture_output=True, text=True, check=True)
    pids = server_pids(ps.stdout)
    for pid in pids:
        os.kill(pid, signal.SIGTERM)
    print(f"Deployed: locked packages installed; stopped {len(pids)} MCP server process(es).", file=sys.stderr)


if __name__ == "__main__":
    main()
