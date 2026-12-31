import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

from scripts.package import create_package


class PackagingTests(unittest.TestCase):
    def make_source(self, root):
        for name in ("app/main.py", "app/__init__.py", "requirements.txt",
                     "requirements.lock.txt", "startup.sh"):
            path = root / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text("# fixture\n", encoding="utf-8")

    def test_archive_contains_only_runtime_files(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.make_source(root)
            for name in (".env", "app/.env", "app/key.pem", "tests/test_api.py",
                         ".venv/secret.py", "try_foundry.py", "app/__pycache__/main.pyc"):
                path = root / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text("private", encoding="utf-8")
            archive = create_package(root, root / "release.zip")
            with ZipFile(archive) as bundle:
                self.assertEqual(set(bundle.namelist()), {
                    "app/main.py", "app/__init__.py", "requirements.txt",
                    "requirements.lock.txt", "startup.sh"})

    def test_missing_runtime_file_rejects_package(self):
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaises(FileNotFoundError):
                create_package(Path(directory), Path(directory) / "release.zip")

    def test_symlink_cannot_add_external_python_file(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.make_source(root)
            external = root / "private.py"
            external.write_text("secret", encoding="utf-8")
            try:
                (root / "app" / "linked.py").symlink_to(external)
            except OSError:
                self.skipTest("Symlink creation requires Windows developer mode")
            with self.assertRaises(ValueError):
                create_package(root, root / "release.zip")

    def test_symlinked_runtime_directory_is_rejected_instead_of_omitted(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.make_source(root)
            external = root / "private_modules"
            external.mkdir()
            (external / "module.py").write_text("secret", encoding="utf-8")
            try:
                (root / "app" / "linked").symlink_to(external, target_is_directory=True)
            except OSError:
                self.skipTest("Symlink creation requires Windows developer mode")
            with self.assertRaises(ValueError):
                create_package(root, root / "release.zip")
