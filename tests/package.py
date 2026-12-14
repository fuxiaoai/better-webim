"""解压发布包，比对源文件，再用相同目录运行 Chrome。"""

import json
import os
from pathlib import Path
import subprocess
import tempfile
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
VERSION = json.loads((ROOT / "package.json").read_text())["version"]
ZIP = ROOT / "dist" / f"better-webim-{VERSION}.zip"


def verify(folder):
    source = ROOT / "extension"
    files = {
        file.relative_to(source).as_posix(): file
        for file in source.rglob("*")
        if file.is_file() and not file.name.startswith(".")
    }
    files.update({"LICENSE": ROOT / "LICENSE", "PRIVACY.md": ROOT / "PRIVACY.md"})
    with ZipFile(ZIP) as archive:
        assert sorted(archive.namelist()) == sorted(files)
        for name, file in files.items():
            assert archive.read(name) == file.read_bytes(), name
        archive.extractall(folder)
    subprocess.run(
        ["node", "--test", "tests/browser.cjs"], cwd=ROOT, check=True,
        env=dict(os.environ, EXTENSION_DIR=str(folder)),
    )


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as temp:
        verify(Path(temp))
