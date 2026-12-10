"""Add a local GLB to the gallery for publication with Git."""

import argparse
import hashlib
import json
import shutil
import struct
from pathlib import Path
from tempfile import NamedTemporaryFile

root = Path(__file__).resolve().parent
manifest = root / "published-models.json"

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("file", type=Path)
parser.add_argument("--title")
parser.add_argument("--category", default="我的藏品")
parser.add_argument("--orbit", help='Initial camera orbit, e.g. "25deg 70deg 110%%"')
args = parser.parse_args()
source = args.file.expanduser()

try:
    with source.open("rb") as model:
        size = source.stat().st_size
        if size > 100 * 1024 * 1024:
            parser.error("GitHub 普通 Git 文件上限为 100 MiB。请先压缩模型。")
        header = model.read(20)
        if source.suffix.lower() != ".glb" or len(header) != 20:
            parser.error("请选择有效的 GLB 2.0 文件。")
        magic, version, length, json_size, chunk_type = struct.unpack("<4sIIII", header)
        if (magic, version, length, chunk_type) != (b"glTF", 2, size, 0x4E4F534A) or json_size > size - 20:
            parser.error("请选择有效的 GLB 2.0 文件。")
        model.seek(0)
        digest = hashlib.file_digest(model, "sha256").hexdigest()
    entries = json.loads(manifest.read_text(encoding="utf-8"))
    if not isinstance(entries, list) or not all(isinstance(item, dict) for item in entries):
        parser.error("藏品列表格式不正确。")
    path = f"models/uploads/{digest}.glb"
    target = root / path
    if any(item.get("model") == "./" + path for item in entries):
        print(f"模型已在藏品列表中：{path}")
    else:
        entry = {
            "title": args.title or source.stem,
            "category": args.category,
            "model": "./" + path,
            "filename": source.name,
        }
        if args.orbit:
            entry["orbit"] = args.orbit

        target.parent.mkdir(parents=True, exist_ok=True)
        if source.resolve() != target:
            shutil.copyfile(source, target)
        with NamedTemporaryFile(mode="w", encoding="utf-8", dir=root, delete=False) as output:
            tmp = Path(output.name)
            try:
                json.dump([entry, *entries], output, ensure_ascii=False, indent=2)
                output.write("\n")
                output.close()
                tmp.chmod(0o644)
                tmp.replace(manifest)
            finally:
                tmp.unlink(missing_ok=True)
        print(f"已加入藏品列表：{path}")
except (OSError, ValueError) as error:
    parser.exit(1, f"{error}\n")
