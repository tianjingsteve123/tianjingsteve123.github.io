#!/usr/bin/env python3
"""Verify the Chinese and English AlphaFold Server reading companions offline.

Run 'python3 verify_server_bilingual.py' beside both Markdown files and both
coverage files. Use verify_server_coverage.py separately for the raw official
documents. These checks verify alignment and provenance, not interpretation.
"""
import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import re

HERE = Path(__file__).resolve().parent
SOURCES = {
    "guide": "2fdd3847949ce3de03a49f6467df9562a45c102340fbd1872eba7d6d6d1d75c3",
    "faq": "d2d1cb134cff08b342c305baaeab5386633c7ba6d5e151ae44d5ba5d9605fe85",
}
COUNTS = {"chapter": 5, "paragraph": 202, "subtitle": 25, "media": 12}
HEADING = re.compile(r"(#{2,3}) (G\d{3}) · (.+)")
LINKS = re.compile(r"\]\((https?://[^)]+)\)")
CODE = re.compile(r"`([^`]+)`")
NUMBER = re.compile(r"\d+(?:\.\d+)?")


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def suffix(row, language):
    ident, page = row["id"], row["guide_url"]
    ranges = [str(a) if a == b else f"{a}–{b}" for a, b in row["faq_line_ranges"]]
    if language == "zh":
        label = f"原段 {ident}"
        faq = "FAQ 第 " + "、".join(ranges) + " 行"
    else:
        label = f"Guide {ident}"
        lines = ", ".join(ranges)
        faq = ("FAQ line " if lines.isdigit() else "FAQ lines ") + lines
    tail = f" [{label}]({page})"
    if ranges:
        tail += f" · [{faq}](https://alphafoldserver.com/faq)"
    return tail


def read(language, path, mapping):
    data = json.loads(mapping.read_text(encoding="utf-8"))
    output = data["output"]
    raw = path.read_bytes()
    text = raw.decode("utf-8")
    lines = text.splitlines()
    require(sha256(raw).hexdigest() == output["sha256"], language + " document SHA-256 mismatch")
    require(len(raw) == output["bytes"] and len(lines) == output["lines"], language + " size mismatch")
    require(data["schema_version"] == 1, language + " unexpected schema")
    for key, expected in SOURCES.items():
        require(data["sources"][key]["sha256"] == expected, language + " unrecognized " + key)
    rows = data["records"]
    require(len(rows) == data["count"] == 244, language + " expected 244 records")
    require(Counter(row["kind"] for row in rows) == data["counts"] == COUNTS, language + " type counts")
    require(sum(bool(row["faq_line_ranges"]) for row in rows) == 129, language + " FAQ count")
    numbers = [row["line"] for row in rows]
    require(numbers == sorted(set(numbers)), language + " duplicate or unordered record")
    actual = [(index, match[2], match[3]) for index, line in enumerate(lines, 1)
              if (match := HEADING.fullmatch(line))]
    expected = [(row["heading_line"], row["id"], row["topic"]) for row in rows]
    require(actual == expected, language + " unexpected heading, identifier or title")
    bodies = {}
    for row in rows:
        ident = row["id"]
        tag = f"{language} {ident} "
        require(ident == f"G{row['line']:03d}", tag + "identifier mismatch")
        require(row["paragraph_line"] == row["heading_line"] + 2, tag + "paragraph offset")
        line = lines[row["paragraph_line"] - 1]
        require(sha256(line.encode()).hexdigest() == row["paragraph_sha256"], tag + "paragraph SHA-256")
        tail = suffix(row, language)
        require(line.endswith(tail), tag + "Guide or FAQ reference")
        body = line[:-len(tail)]
        require(len(body) > 20 and body.count("`") % 2 == 0, tag + "invalid paragraph")
        require(LINKS.findall(body) == row["evidence_urls"], tag + "evidence URLs")
        bodies[ident] = body
    require(len(set(bodies.values())) == len(rows), language + " duplicate paragraph")
    return data, bodies, LINKS.findall(text), [line.split(" ")[0] for line in lines if HEADING.fullmatch(line)]


def check(args):
    zh, source, source_urls, source_levels = read("zh", args.zh, args.zh_coverage)
    en, target, target_urls, target_levels = read("en", args.en, args.en_coverage)
    require(en["language"] == "en" and en["translated_from"] == dict(zh["output"], language="zh"),
            "Translation not linked to this Chinese document")
    for key in ("line_convention", "sources", "excluded_nonblank_lines"):
        require(zh[key] == en[key], "Metadata differs for " + key)
    require(source_levels == target_levels, "Heading depth mismatch")
    require(source_urls == target_urls and len(source_urls) == 431, "Link order or count mismatch")
    for z, e in zip(zh["records"], en["records"]):
        ident = z["id"]
        expected = dict(z, topic=e["topic"], paragraph_sha256=e["paragraph_sha256"],
                        zh_paragraph_sha256=z["paragraph_sha256"])
        require(e == expected, ident + " mapping mismatch")
        first, second = source[ident], target[ident]
        require(CODE.findall(first) == CODE.findall(second), ident + " inline code mismatch")
        if ident == "G114":
            first = first.replace("2024 年 7 月", "July 2024")
        if ident == "G182":
            first = first.replace("2,500 万", "25,000,000")
        require(Counter(NUMBER.findall(z["topic"] + " " + first)) ==
                Counter(NUMBER.findall(e["topic"] + " " + second)), ident + " numeric mismatch")
    print("OK | 244 paired entries | 129 FAQ annotations | 431 ordered link targets")
    print("Verified both documents, mappings, source hashes, references, inline code and numeric tokens.")


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    cli.add_argument("--zh", type=Path, default=HERE / "server-deep.zh.md")
    cli.add_argument("--en", type=Path, default=HERE / "server-deep.en.md")
    cli.add_argument("--zh-coverage", type=Path, default=HERE / "server-coverage.json")
    cli.add_argument("--en-coverage", type=Path, default=HERE / "server-coverage.en.json")
    try:
        check(cli.parse_args())
    except (ValueError, IndexError, KeyError, TypeError, OSError) as error:
        cli.exit(1, "FAILED | " + str(error) + "\n")
