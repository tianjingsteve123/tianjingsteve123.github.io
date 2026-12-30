"""Check the Computer Science issue index and daily JSON files offline."""
import json
import math
import re
import sys
from datetime import date, datetime, timedelta
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1] / "site" / "computer-science"
PROJECTS = {
    "vLLM": ("vllm-project/vllm", "vllm.ai"),
    "SGLang": ("sgl-project/sglang", "sglang.io"),
    "Strata": ("niko1221/strata", None),
    "Hugging Face": ("huggingface", "huggingface.co"),
    "InferenceX": ("semianalysisai/inferencex", "inferencex.semianalysis.com"),
}
TRAINING_PROJECTS = {
    "Ray": ("ray-project/ray", "ray.io"),
    "PyTorch": ("pytorch/pytorch", "pytorch.org"),
    "Megatron Core": ("nvidia/megatron-lm", None),
    "verl": ("verl-project/verl", "verl.readthedocs.io"),
}
ROBOTICS_PROJECTS = {"Fine-tuning", "Robot RL", "Lab automation"}
# The latest model may be available by API before its weights reach the Hub.
MODEL_PUBLISHERS = {
    "MiniMax": ("minimax.io",),
    "GLM": ("z.ai",),
    "Nemotron": ("nvidia.com",),
    "Inkling": ("thinkingmachines.ai",),
    "Muse": ("ai.meta.com", "research.meta.ai", "dev.meta.ai", "about.fb.com"),
}
SLUG = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")


def require(ok, message):
    if not ok:
        raise ValueError(message)


def fields(obj, names, where):
    require(isinstance(obj, dict), f"{where} must be an object")
    for name in names.split():
        value = obj.get(name)
        require(isinstance(value, str) and value.strip(), f"{where}.{name} needs text")


def day(value):
    require(isinstance(value, str) and date.fromisoformat(value).isoformat() == value,
            f"Expected a YYYY-MM-DD date, got {value!r}")
    return value


def references(obj, where, project=None, projects=PROJECTS):
    require(isinstance(obj, dict), f"{where} must be an object")
    refs = obj.get("refs")
    require(isinstance(refs, list), f"{where}.refs must be an array")
    family = obj.get("family")
    if family is not None:
        require(project == "Hugging Face" and isinstance(family, str) and family in MODEL_PUBLISHERS,
                f"{where} has an unknown or misplaced model family")
    primary = False
    publisher = False
    for pair in refs:
        require(isinstance(pair, list) and len(pair) == 2 and
                all(isinstance(s, str) and s.strip() for s in pair),
                f"{where}.refs needs [label, URL] pairs")
        url = pair[1]
        parts = urlsplit(url)
        require(url.startswith("https://") and parts.hostname and parts.username is None
                and parts.port != 0
                and not re.search(r"[\s\\\x00-\x1f\x7f]", url), f"{where} has unsafe URL {url!r}")
        if project:
            repo, domain = projects[project]
            host, path = parts.hostname, unquote(parts.path).lower().strip("/")
            if parts.port in (None, 443) and ".." not in path.split("/"):
                primary |= (host == "github.com" and (path == repo or path.startswith(repo + "/")))
                primary |= bool(domain and (host == domain or host.endswith("." + domain)))
                publisher |= any(host == d or host.endswith("." + d)
                                 for d in MODEL_PUBLISHERS.get(family, ()))
    if family:
        require(publisher, f"{where} needs an official {family} source")
    elif project:
        require(primary, f"{where} needs a primary {project} reference")


def trending_snapshot(snapshot):
    fields(snapshot, "observedAt", "trending")
    observed = datetime.fromisoformat(snapshot["observedAt"])
    require(observed.utcoffset() == timedelta(hours=8), "Timestamp the public Trending list in UTC+8")
    models = snapshot.get("models")
    require(isinstance(models, list) and len(models) >= 5 and
            all(isinstance(key, str) and re.fullmatch(r"[\w-]+/[\w-][\w.-]*", key) for key in models)
            and len(set(models)) == len(models), "Keep at least five distinct owner/model IDs in public rank order")


def community_issue(data, *, training=False, robotics=False):
    projects = ROBOTICS_PROJECTS if robotics else TRAINING_PROJECTS if training else PROJECTS
    unexpected = set(data) - {"date", "start", "cutoff", "lead", "communities"}
    require(not unexpected, f"Unexpected fields in developer brief: {sorted(unexpected)}")
    groups = data.get("communities")
    require(isinstance(groups, list) and groups, "Include at least one project")
    seen = set()
    ids = {p.lower().replace(" ", "-") for p in projects} | {"inferencemax"}
    for group in groups:
        fields(group, "project", "community")
        project = group["project"]
        require(project in projects and project not in seen, f"Unknown or repeated project {project}")
        seen.add(project)
        if "trending" in group:
            require(project == "Hugging Face", "Only Hugging Face has a Trending snapshot")
            trending_snapshot(group["trending"])
            fields(group, "note", project)
        if "note" in group:
            fields(group, "note", project)
        articles = group.get("articles")
        require(isinstance(articles, list), f"{project}.articles must be an array")
        if training or robotics:
            require(articles, f"Omit {project} until there is a verified story")
        families = set()
        for i, item in enumerate(articles):
            where = f"{project}.articles[{i}]"
            fields(item, "id status title body implication", where)
            if "sourceDate" in item or (not robotics and data["date"] >= "2026-12-19"):
                fields(item, "sourceDate", where)
                require(day(item["sourceDate"]) <= data["date"], f"{where} has a future source date")
            slug = item["id"]
            require(SLUG.fullmatch(slug) and slug not in ids, f"{where} has invalid or repeated ID {slug!r}")
            ids.add(slug)
            if robotics:
                # Robotics categories cover multiple projects and publishers.
                references(item, where)
                require(item["refs"], f"{where} needs a source")
            else:
                references(item, where, project, projects)
            if "rankValues" in item:
                values = item["rankValues"]
                require(project == "PyTorch" and isinstance(values, list) and len(values) == 4
                        and all(type(x) is int and 0 <= x <= 9999 for x in values),
                        f"{where}.rankValues needs four small integer inputs for the PyTorch example")
            if "family" in item:
                family = item["family"]
                require(family and family not in families, f"{where} needs a distinct model family")
                families.add(family)
            if "chart" in item:
                chart = item["chart"]
                fields(chart, "label unit", where + ".chart")
                rows = chart.get("rows")
                require(isinstance(rows, list) and rows, f"{where}.chart needs rows")
                for row in rows:
                    require(isinstance(row, list) and len(row) == 2 and
                            isinstance(row[0], str) and row[0].strip() and
                            type(row[1]) in (int, float) and math.isfinite(row[1]) and row[1] >= 0,
                            f"{where}.chart needs [label, nonnegative number] rows")
                require(any(value for _, value in rows), f"{where}.chart needs a positive scale")


def legacy_issue(data):
    events = data.get("events")
    require(isinstance(events, list) and events, "Missing archived events")
    for i, event in enumerate(events):
        where = f"events[{i}]"
        fields(event, "company date title fact impact", where)
        day(event["date"])
        references(event, where)
        require(event["refs"], f"{where} needs a source")
    watch = data.get("watch", [])
    require(isinstance(watch, list), "watch must be an array")
    for i, entry in enumerate(watch):
        references(entry, f"watch[{i}]")
    if data.get("lesson") is not None:
        lesson = data["lesson"]
        fields(lesson, "id", "lesson")
        require(SLUG.fullmatch(lesson["id"]), "Invalid lesson ID")
        references(lesson, "lesson")


def check(root=ROOT, *, training=False, robotics=False):
    route = "robotics" if robotics else "training" if training else "daily"
    path = root / ("issues.json" if route == "daily" else f"{route}-issues.json")
    folder = root / route
    try:
        dates = json.loads(path.read_text(encoding="utf-8"))
        require(isinstance(dates, list) and dates, "Expected a nonempty date array")
        require(dates == sorted({day(d) for d in dates}, reverse=True), "Dates must be unique and newest first")
        files = {p.stem for p in folder.glob("*.json")}
        require(set(dates) == files, f"Index and daily files differ at {sorted(set(dates) ^ files)}")
        for stamp in dates:
            path = folder / f"{stamp}.json"
            data = json.loads(path.read_text(encoding="utf-8"))
            fields(data, "date start cutoff lead" if training else "date cutoff lead", "issue")
            require(data["date"] == stamp, "Issue date must match its filename")
            cutoff = datetime.strptime(data["cutoff"], "%Y-%m-%d %H:%M")
            require(cutoff.date().isoformat() == stamp, "Cutoff must fall on the issue date")
            if data.get("start"):
                require(datetime.strptime(data["start"], "%Y-%m-%d %H:%M") < cutoff,
                        "Start must precede cutoff")
            if route == "daily" and stamp < "2026-12-17":
                legacy_issue(data)
            else:
                community_issue(data, training=training, robotics=robotics)
        return len(dates)
    except (OSError, ValueError, OverflowError) as error:
        raise ValueError(f"{path}: {error}") from error


if __name__ == "__main__":
    try:
        print(f"Checked {check()} inference/archive issues, {check(training=True)} Training Daily issues "
              f"and {check(robotics=True)} Robotics Daily issues.")
    except ValueError as error:
        sys.exit(str(error))
