"""Local/GitHub CI. Never invokes live smoke tests, sync or Azure clients."""
import os
from pathlib import Path
import subprocess
import sys


def main() -> int:
    if sys.version_info[:2] != (3, 12):
        print("CI requires Python 3.12, matching Azure App Service.", file=sys.stderr)
        return 1
    root = Path(__file__).resolve().parents[1]
    environment = os.environ.copy()
    environment["PYTHON_DOTENV_DISABLED"] = "1"
    environment["PYTHONUTF8"] = "1"
    for name in ("AZURE_OPENAI_API_KEY", "AZURE_SEARCH_ADMIN_KEY",
                 "AI_SERVICE_API_KEY", "AI_SERVICE_ADMIN_KEY"):
        environment.pop(name, None)
    try:
        print("Checking installed dependencies", flush=True)
        subprocess.run([sys.executable, "-m", "pip", "check"],
                       cwd=root, env=environment, check=True)
        print("Checking Python syntax", flush=True)
        files = [root / "manage.py"]
        for folder in ("app", "scripts", "tests"):
            files.extend((root / folder).rglob("*.py"))
        for path in files:
            compile(path.read_bytes(), str(path), "exec")
        print("Running unit tests (no live Azure calls)", flush=True)
        subprocess.run([sys.executable, "-m", "unittest", "discover", "-s", "tests",
                        "-t", ".", "-p", "test_*.py", "-v"],
                       cwd=root, env=environment, check=True)
    except (subprocess.CalledProcessError, SyntaxError) as error:
        print(f"CI failed: {error}", file=sys.stderr)
        return 1
    print("AI service CI passed.", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
