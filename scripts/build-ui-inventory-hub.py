#!/usr/bin/env python3
"""Build the local UI evidence hub from a curated catalogue, without network access.

Screenshots and QA data stay in the ignored audit directory. This command checks
every referenced local asset before replacing either public entry point. It never
changes the product checklist or the app.
"""
import argparse
import copy
import hashlib
import json
from pathlib import Path
import re
import struct
from urllib.parse import unquote, urlsplit


REPO = Path(__file__).resolve().parents[1]
MARKER = "go-atleta-inventory-hub"


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def local_asset(root, value):
    """Resolve only existing files inside the chosen audit directory."""
    parsed = urlsplit(value)
    if parsed.scheme or parsed.netloc or not parsed.path:
        raise ValueError(f"Expected a local asset: {value}")
    candidate = (root / unquote(parsed.path)).resolve()
    if not candidate.is_relative_to(root) or not candidate.is_file():
        raise ValueError(f"Missing or out-of-scope asset: {value}")
    return candidate


def image(root, value):
    if not value:
        return None
    result = {"src": value} if isinstance(value, str) else copy.deepcopy(value)
    asset = local_asset(root, result["src"])
    with asset.open("rb") as stream:
        head = stream.read(24)
    if head[:8] == b"\x89PNG\r\n\x1a\n":
        result["width"], result["height"] = struct.unpack(">II", head[16:24])
    return result


def validate_link(root, value):
    if not value:
        return
    parsed = urlsplit(value)
    if parsed.scheme:
        if parsed.scheme not in {"http", "https"}:
            raise ValueError(f"Unsupported link scheme: {value}")
    elif parsed.netloc:
        raise ValueError(f"Protocol-relative link is not allowed: {value}")
    elif parsed.path:
        local_asset(root, value)


def current_capture(root, value):
    if not value:
        return None
    capture = {"src": value} if isinstance(value, str) else value
    filename = Path(urlsplit(capture["src"]).path).name
    if (capture.get("current") is False or re.match(r"antes\b", filename, re.I)
            or re.match(r"antes\b", capture.get("label") or "", re.I)):
        return None
    result = image(root, value)
    result.pop("current", None)
    for key in ("label", "alt"):
        if result.get(key):
            label = re.sub(r"\s*\(sem captura antes\)", "", result[key], flags=re.I)
            label = re.sub(r"^Ver depois (?=no tema)", "Ver ", label, flags=re.I)
            result[key] = re.sub(r"^depois(?:\s*[:·–—-]\s*|\s+|$)", "", label, flags=re.I).strip()
    return result


def current_items(area):
    items = {}
    for item in area["items"]:
        if item["id"] in items:
            raise ValueError(f"Duplicate item: {(area['id'], item['id'])}")
        items[item["id"]] = item
    redirects = {}
    for item_id, item in items.items():
        if "supersededBy" not in item:
            continue
        seen = {item_id}
        target = item["supersededBy"]
        while True:
            if not isinstance(target, str) or target not in items:
                raise ValueError(f"Invalid supersededBy target for {area['id']}/{item_id}: {target!r}")
            if target in seen:
                raise ValueError(f"Cyclic supersededBy for {area['id']}/{item_id}")
            seen.add(target)
            if "supersededBy" not in items[target]:
                redirects[item_id] = target
                break
            target = items[target]["supersededBy"]
    area["itemRedirects"] = redirects
    return [item for item_id, item in items.items() if item_id not in redirects]


def prepare(root, catalogue):
    data = copy.deepcopy(catalogue)
    data.setdefault("title", "Inventário de interface")
    data.setdefault("subtitle", "Encontre telas, abas e fluxos do Go Atleta.")
    data.setdefault("scopeNote", "Capturas locais com dados fictícios. Cada recorte informa seu contexto de validação.")
    data.setdefault("updatedAt", "14 nov 2026")
    data.pop("pages", None)
    data.pop("archive", None)
    area_ids = set()
    item_count = 0
    image_paths = set()
    for area in data["areas"]:
        if area["id"] in area_ids:
            raise ValueError(f"Duplicate area: {area['id']}")
        area_ids.add(area["id"])
        validate_link(root, area.get("preview", {}).get("url"))
        area["items"] = current_items(area)
        item_count += len(area["items"])
        for item in area["items"]:
            for state in [item, *item.get("variants", [])]:
                capture = state.pop("after", None) or state.get("capture") or state.get("image")
                for legacy_key in ("before", "beforeLabel", "afterLabel", "comparison", "image"):
                    state.pop(legacy_key, None)
                state["capture"] = current_capture(root, capture)
                if state["capture"]:
                    image_paths.add(state["capture"]["src"])
                state["extraImages"] = [extra for value in state.get("extraImages", [])
                                        if (extra := current_capture(root, value))]
                image_paths.update(x["src"] for x in state["extraImages"])
            source = item.get("source")
            validate_link(root, source.get("url") if isinstance(source, dict) else source)
            validate_link(root, item.get("preview", {}).get("url"))
    for entry in data.get("references", []):
        validate_link(root, entry.get("url"))
    for row in data.get("coverage", {}).get("rows", []):
        source = row.get("source")
        url = source.get("url") if isinstance(source, dict) else source
        if url and urlsplit(url).path not in {"inventario.html", "index.html"}:
            validate_link(root, url)
    stats = {
        "areas": len(area_ids), "recortes": item_count,
        "recortes_redirecionados": sum(len(a["itemRedirects"]) for a in data["areas"]),
        "imagens_referenciadas": len(image_paths),
    }
    return data, stats


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, required=True, help="Existing ignored audit directory")
    parser.add_argument("--catalog", type=Path, required=True, help="Curated hub data JSON")
    parser.add_argument("--template", type=Path,
                        default=REPO / "docs/ui/inventory/hub-template.html")
    args = parser.parse_args()
    root = args.root.resolve(strict=True)
    template = args.template.read_text(encoding="utf-8")
    if template.count("__INVENTORY_DATA__") != 1:
        raise ValueError("The template must contain exactly one data placeholder")
    data, stats = prepare(root, read_json(args.catalog))
    encoded = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    # A caption containing </script> must remain data, never executable markup.
    for character, escaped in (("&", "\\u0026"), ("<", "\\u003c"), (">", "\\u003e"),
                               ("\u2028", "\\u2028"), ("\u2029", "\\u2029")):
        encoded = encoded.replace(character, escaped)
    document = template.replace("__INVENTORY_DATA__", encoded)
    if MARKER not in document:
        document = document.replace("<head>", f'<head><meta name="{MARKER}" content="1">', 1)
    if MARKER not in document:
        raise ValueError("Cannot mark generated document")
    previous = root / "index.html"
    archive = root / "index-editorial.html"
    if previous.exists() and MARKER not in previous.read_text(encoding="utf-8"):
        if archive.exists() and archive.read_bytes() != previous.read_bytes():
            raise ValueError("A different archived entry point already exists; preserve both manually")
        archive.write_bytes(previous.read_bytes())
    (root / "inventario.html").write_text(document, encoding="utf-8")
    previous.write_text(document, encoding="utf-8")
    receipt = {
        "stats": stats, "catalog": str(args.catalog),
        "template_sha256": hashlib.sha256(template.encode()).hexdigest(),
        "html_sha256": hashlib.sha256(document.encode()).hexdigest(),
        "limits": "Asset integrity only; browser and UI/UX review are recorded separately.",
    }
    (root / "lote-10/hub-build.json").write_text(json.dumps(receipt, indent=2), encoding="utf-8")
    print(json.dumps(stats, ensure_ascii=False))


if __name__ == "__main__":
    main()
