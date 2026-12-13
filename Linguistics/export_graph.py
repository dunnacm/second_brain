"""Refresh the FreeMind file used to import the Linguistics hierarchy into EdrawMind."""

from itertools import count
from pathlib import Path
import re
from tempfile import NamedTemporaryFile
import xml.etree.ElementTree as ET


PROJECT = Path(__file__).resolve().parent
OUTPUT = Path(r"C:\Users\dunnc\OneDrive\Desktop\mind_map\Academic\Linguistics\Linguistics graph.mm")
VAULT_COPY = PROJECT / OUTPUT.name
COLORS = ("#345B79", "#775B8C", "#92622E", "#287169", "#714F60", "#51663E")
LINK = re.compile(r"\[\[([^|#\]]+)(?:[|#][^\]]*)?\]\]")


def export():
    pages = sorted(PROJECT.rglob("*.md"))
    by_title = {}
    for page in pages:
        by_title.setdefault(page.stem.casefold(), []).append(page)

    def resolve(target, source):
        path = Path(target.removesuffix(".md") + ".md")
        for base in (source.parent, PROJECT.parent, PROJECT):
            candidate = (base / path).resolve()
            if candidate in pages:
                return candidate
        matches = by_title.get(path.stem.casefold(), []) if len(path.parts) == 1 else []
        if len(matches) == 1:
            return matches[0]
        raise ValueError(f"Check link {target!r} in {source.name}")

    hub = PROJECT / "LINGUISTICS.md"
    graph = {}
    for page in pages:
        text = page.read_text(encoding="utf-8-sig")
        front = re.match(r"\A---\n(.*?)\n---(?:\n|$)", text, re.S)
        targets = []
        for field in ("down", "mnemonics"):
            block = re.search(
                rf"^{field}:[^\n]*(?:\n(?:[ \t]+[^\n]*|-[ \t]+[^\n]*))*",
                front[1] if front else "", re.M,
            )
            if block:
                targets.extend(LINK.findall(block[0]))
        if page == hub:
            targets.extend(LINK.findall(text[front.end():] if front else text))
        graph[page] = list(dict.fromkeys(resolve(t, page) for t in targets))

    tree = ET.Element("map", version="1.0.1")
    visited = set()
    ids = count(1)

    def append(page, parent, ancestors, color):
        if page in ancestors:
            raise ValueError("Circular branch: " + " > ".join(p.stem for p in (*ancestors, page)))
        visited.add(page)
        depth = len(ancestors)
        topic = ET.SubElement(parent, "node", TEXT=page.stem, ID=f"ID_{next(ids)}", COLOR=color)
        if depth >= 2 and graph[page]:
            topic.set("FOLDED", "true")
        if depth < 3:
            ET.SubElement(topic, "font", NAME="SansSerif", SIZE=("20", "16", "14")[depth], BOLD="true")
        for i, child in enumerate(graph[page]):
            branch_color = COLORS[i % len(COLORS)] if page == PROJECT / "Categories.md" else color
            append(child, topic, (*ancestors, page), branch_color)

    append(hub, tree, (), "#263D51")
    missing = set(pages) - visited
    if missing:
        raise ValueError("Unreachable notes: " + ", ".join(str(p.relative_to(PROJECT)) for p in sorted(missing)))
    ET.indent(tree)
    data = ET.tostring(tree, encoding="utf-8", xml_declaration=True)
    def verify(topic, page):
        children = topic.findall("node")
        if topic.get("TEXT") != page.stem or len(children) != len(graph[page]):
            raise ValueError(f"Export mismatch at {page.name}")
        for child, expected in zip(children, graph[page]):
            verify(child, expected)

    saved = ET.fromstring(data)
    verify(saved.find("node"), hub)
    for destination in (OUTPUT, VAULT_COPY):
        destination.parent.mkdir(parents=True, exist_ok=True)
        with NamedTemporaryFile(dir=destination.parent, suffix=".tmp", delete=False) as handle:
            temporary = Path(handle.name)
        try:
            temporary.write_bytes(data)
            verify(ET.parse(temporary).getroot().find("node"), hub)
            temporary.replace(destination)
        finally:
            temporary.unlink(missing_ok=True)
        if destination.read_bytes() != data:
            raise ValueError(f"Export changed during verification: {destination}")
    print(f"{OUTPUT}: verified {len(visited)} notes across {len(list(saved.iter('node')))} topics.")
    print(f"Matching vault copy: {PROJECT.name}/{VAULT_COPY.name}")


if __name__ == "__main__":
    export()
