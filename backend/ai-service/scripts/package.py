"""Build an allowlisted source zip for Azure's Linux/Oryx remote build."""
import argparse
import os
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile


def create_package(source: Path, destination: Path) -> Path:
    source = source.resolve()
    required = [source / name for name in (
        "app/main.py", "requirements.txt", "requirements.lock.txt", "startup.sh")]
    for path in required:
        if not path.is_file():
            raise FileNotFoundError(f"Missing runtime file: {path.name}")
    for directory, folders, filenames in os.walk(source / "app", followlinks=False):
        for name in folders + filenames:
            if (Path(directory) / name).is_symlink():
                raise ValueError("Symlinks are not allowed in the runtime tree")
    files = sorted((source / "app").rglob("*.py")) + required[1:]
    for path in files:
        relative = path.relative_to(source)
        if any((source / Path(*relative.parts[:i])).is_symlink()
               for i in range(1, len(relative.parts) + 1)):
            raise ValueError(f"Symlink is not allowed: {relative}")
        if not path.resolve().is_relative_to(source):
            raise ValueError("Runtime file escapes source directory")
    destination.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(destination, "w", compression=ZIP_DEFLATED) as bundle:
        for path in files:
            bundle.write(path, path.relative_to(source).as_posix())
    return destination


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=Path("artifacts/ai-service.zip"))
    arguments = parser.parse_args()
    archive = create_package(Path(__file__).resolve().parents[1], arguments.output.resolve())
    print(f"Deployment package: {archive}")
