"""Rebuild Folio.html, run the tests, refresh site/index.html and deploy to Netlify.

Usage:
    python deploy.py            build, test, copy, deploy to production
    python deploy.py --preview  same, but publish a draft preview URL instead
    python deploy.py --no-deploy  build, test and copy only
"""

from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parent
SITE = ROOT / "site"


def run(cmd, step):
    print(f"\n== {step} ==", flush=True)
    if subprocess.run(cmd, cwd=ROOT).returncode != 0:
        sys.exit(f"Stopped: {step} failed. Nothing was deployed.")


def python_with_fonttools():
    venv = ROOT / ".venv" / ("Scripts/python.exe" if sys.platform == "win32" else "bin/python")
    return str(venv) if venv.exists() else sys.executable


def main():
    args = set(sys.argv[1:])
    run([python_with_fonttools(), "build.py"], "Build Folio.html")

    node = shutil.which("node")
    if node:
        run([node, "test_layout.js"], "Layout test")
        run([node, "test_editor.js"], "Editor test")
    else:
        print("\nNode not found: skipping JavaScript tests.")

    SITE.mkdir(exist_ok=True)
    shutil.copyfile(ROOT / "Folio.html", SITE / "index.html")
    print(f"\n== Copied Folio.html to {SITE / 'index.html'} ==")

    if "--no-deploy" in args:
        return
    npx = shutil.which("npx")
    if not npx:
        sys.exit(
            "npx not found. Install Node.js, or drag the site folder onto https://app.netlify.com/drop"
        )
    cmd = [npx, "--yes", "netlify-cli", "deploy", "--dir", "site"]
    if "--preview" not in args:
        cmd.append("--prod")
    run(cmd, "Deploy to Netlify")


if __name__ == "__main__":
    main()
