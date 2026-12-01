"""Prepare and verify the two Windows workbench delivery folders."""
import argparse
import csv
import hashlib
import json
import os
import posixpath
import re
import shutil
from html.parser import HTMLParser
from pathlib import Path, PurePosixPath
from urllib.parse import quote, unquote, urlsplit

MANIFEST = "workbench-manifest.json"
ABS_SOURCE = "开发接入/工作台源码"
ABS_ENTRY = (
    "ABS/按募集说明书分项目/01_华泰-泰平1号_第1期/"
    "05_第1期实编与三轮复核/全流程工作台.html"
)
ARCHIVE_COPIES = {
    "01 原始输入/原始资料包/HKEX合规文件.zip": "HKEX合规文件.zip",
    "01 原始输入/原始资料包/【港股】信达国际2025年ESG报告（未定稿） .zip": "信达国际.zip",
}


class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.urls = []

    def handle_starttag(self, tag, attrs):
        self.urls.extend(value for key, value in attrs if key in {"src", "href"} and value)


def long_path(path):
    if os.name != "nt":
        return path
    text = str(path)
    if text.startswith("\\\\?\\"):
        return path
    if text.startswith("\\\\"):
        return Path("\\\\?\\UNC\\" + text[2:])
    return Path("\\\\?\\" + text)


def fingerprint(file):
    sha = hashlib.sha256()
    with file.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            sha.update(block)
    return {"bytes": file.stat().st_size, "sha256": sha.hexdigest()}


def build_manifest(root, name, reference=None):
    records = {
        file.relative_to(root).as_posix(): fingerprint(file)
        for file in sorted(root.rglob("*"))
        if file.is_file()
    }
    entry = "全流程工作台.html" if name == "esg" else ABS_ENTRY
    excluded = {}

    def local(base, url):
        ref = urlsplit(url)
        if ref.scheme in {"data", "https", "http", "mailto", "javascript"} or not ref.path:
            return None
        relative = posixpath.normpath(str(PurePosixPath(base).parent / unquote(ref.path)))
        if ref.netloc or ref.scheme or relative.startswith(("/", "../")) or "\\" in relative:
            raise ValueError(f"引用超出交付包 {base} / {url[:160]}")
        if relative not in records:
            raise ValueError(f"引用文件缺失 {base} / {relative}")
        return relative

    def source(base, url, item):
        path = local(base, url)
        if records[path] != {"bytes": int(item["size"]), "sha256": item["sha"]}:
            raise ValueError(f"来源记录校验失败 {path}")
        return path

    page = (root / entry).read_text(encoding="utf-8-sig")
    db = json.loads(re.search(r'<script type="application/json" id="db">(.*?)</script>', page, re.S)[1])
    if name == "esg":
        sources = {sid: source(entry, quote(item["path"]), item) for sid, item in db["sources"].items()}
        reports = [
            local(entry, "04 最终输出/" + file)
            for file in ["十环节复核报表.pdf", "信達國際2025年環境社會及管治報告.pdf", "编制与差异复核.xlsx"]
        ]
        if len(db["stages"]) != 10 or not db["plots"] or not db["report"]:
            raise ValueError("ESG 环节、图表或合成稿数据缺失")
        charts = len(db["plots"])
        required = [entry, *reports]
        # The two original archives have separate byte-identical copies under reference-202609.
        if reference:
            for path, copy in ARCHIVE_COPIES.items():
                if records[path] != fingerprint(reference / copy):
                    raise ValueError(f"原始 ZIP 与归档副本不一致 {path}")
                excluded[path] = records[path]
    else:
        with (root / "文件清单_SHA256.csv").open(encoding="utf-8-sig", newline="") as stream:
            for row in csv.DictReader(stream):
                path = row["包内路径"]
                if records.get(path) != {"bytes": int(row["字节数"]), "sha256": row["SHA256"]}:
                    raise ValueError(f"ABS 原交付清单校验失败 {path}")
        required = ["开始使用.html", entry, *(
            f"{ABS_SOURCE}/{file}" for file in ("template.html", "project.json", "workbench.js", "workbench.css")
        )]
        project = json.loads((root / ABS_SOURCE / "project.json").read_text(encoding="utf-8-sig"))
        if project != db:
            raise ValueError("ABS 源码数据与交付页面数据不一致")
        sources = {
            sid: source(entry, url, db["detailData"]["src"][sid]) for sid, url in db["files"].items()
        }
        reports = [local(entry, url) for url in db["pdf"]]
        images = [local(entry, "图表底稿/" + quote(file)) for file in db["pics"]]
        if len(reports) != 10 or not images or "/00_" not in sources["S001"]:
            raise ValueError("ABS 环节报表、图表或跨期引用缺失")
        charts = len(images)

    if len(sources) != {"esg": 174, "abs": 155}[name]:
        raise ValueError(f"{name} 来源记录数异常 {len(sources)}")

    links = []
    for path in records:
        if path.endswith((".html", ".htm")):
            text = (root / path).read_text(encoding="utf-8-sig")
            parser = Links()
            parser.feed(text)
            base = entry if path == f"{ABS_SOURCE}/template.html" else path
            links.extend(target for url in parser.urls if (target := local(base, url)))
        elif path.endswith((".js", ".json", ".css")) and excluded:
            text = (root / path).read_text(encoding="utf-8-sig")
        else:
            continue
        for archive in excluded:
            if Path(archive).name in unquote(text):
                raise ValueError(f"页面或脚本仍引用原始 ZIP {path} / {archive}")
    for path in required:
        if path not in records:
            raise ValueError(f"入口或运行资源缺失 {path}")
    for path in excluded:
        if path in sources.values() or path in links:
            raise ValueError(f"仍有引用指向原始 ZIP {path}")
        del records[path]

    return {
        "version": 1,
        "workbench": name,
        "entry": entry,
        "sources": sources,
        "crossPeriodSources": sum(url.startswith("../../") for url in db["files"].values()) if name == "abs" else 0,
        "stageReports": reports,
        "charts": charts,
        "staticLinks": len(links),
        "excludedArchives": excluded,
        "directories": sorted(d.relative_to(root).as_posix() for d in root.rglob("*") if d.is_dir()),
        "files": [{"path": path, **record} for path, record in records.items()],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--esg-root", type=Path, required=True)
    parser.add_argument("--abs-root", type=Path, required=True)
    parser.add_argument("--esg-archive-reference", type=Path, help="Directory with the separate original ESG ZIP copies")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--verify-inputs", action="store_true", help="Recheck incoming files against the prepared manifests")
    args = parser.parse_args()
    output = long_path(args.output.resolve())
    inputs = {
        "esg": long_path(args.esg_root.resolve(strict=True)),
        "abs": long_path(args.abs_root.resolve(strict=True)),
    }
    for root in inputs.values():
        if output == root or output in root.parents or root in output.parents:
            raise ValueError(f"发布目录必须与原始目录分开 {output}")

    for name, root in inputs.items():
        manifest = build_manifest(root, name, args.esg_archive_reference if name == "esg" else None)
        target = output / name
        if args.verify_inputs:
            if manifest != json.loads((target / MANIFEST).read_text(encoding="utf-8")):
                raise ValueError(f"原始交付包与发布清单不一致 {root}")
        else:
            target.mkdir(parents=True, exist_ok=True)
            manifest_text = json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"
            if (target / MANIFEST).exists() and (target / MANIFEST).read_text(encoding="utf-8") != manifest_text:
                raise ValueError(f"已存在不同的发布清单 {target / MANIFEST}")
            for path in manifest["directories"]:
                (target / path).mkdir(parents=True, exist_ok=True)
            for record in manifest["files"]:
                path = record["path"]
                if not (target / path).exists():
                    shutil.copy2(root / path, target / path)
                if fingerprint(target / path) != {"bytes": record["bytes"], "sha256": record["sha256"]}:
                    raise ValueError(f"发布副本校验失败 {target / path}")
            if not (target / MANIFEST).exists():
                (target / MANIFEST).write_text(manifest_text, encoding="utf-8")
        print(json.dumps({
            "workbench": name, "files": len(manifest["files"]), "sources": len(manifest["sources"]),
            "crossPeriodSources": manifest["crossPeriodSources"], "stageReports": len(manifest["stageReports"]),
            "charts": manifest["charts"], "staticLinks": manifest["staticLinks"],
            "excludedArchives": list(manifest["excludedArchives"]),
            "bytes": sum(record["bytes"] for record in manifest["files"]),
        }, ensure_ascii=False))


if __name__ == "__main__":
    main()
