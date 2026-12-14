"""生成一个直接包含 manifest.json 的浏览器扩展 ZIP。"""

import hashlib
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
EXTENSION = ROOT / "extension"


def build():
    manifest = json.loads((EXTENSION / "manifest.json").read_text(encoding="utf-8"))
    version = manifest["version"]
    if version != json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]:
        raise ValueError("package.json 与 manifest.json 的版本不一致")

    paths = {
        "manifest.json",
        *manifest["icons"].values(),
        manifest["background"]["service_worker"],
        manifest["action"]["default_popup"],
        "popup/popup.css",
        "popup/popup.js",
        "filename.js",
        "先看这里.html",
        "help/popup.png",
        "help/preview.png",
    }
    for entry in manifest["content_scripts"]:
        paths.update(entry["js"])

    output = ROOT / "dist" / f"better-webim-{version}.zip"
    output.parent.mkdir(exist_ok=True)
    with ZipFile(output, "w") as bundle:
        for name in sorted(paths | {"LICENSE", "PRIVACY.md"}):
            source = (ROOT if name in {"LICENSE", "PRIVACY.md"} else EXTENSION) / name
            entry = ZipInfo(name)
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            bundle.writestr(entry, source.read_bytes(), compress_type=ZIP_DEFLATED)

    digest = hashlib.sha256(output.read_bytes()).hexdigest()
    print(output.relative_to(ROOT), "SHA-256", digest)


if __name__ == "__main__":
    build()
