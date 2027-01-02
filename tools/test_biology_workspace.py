"""Check the two static entrances, industry catalog and archived project links."""
from hashlib import sha256
from html.parser import HTMLParser
import json
from pathlib import Path
import unittest
from urllib.parse import urljoin, urlsplit
from xml.etree.ElementTree import TreeBuilder

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "site"
WORKSPACE = "/digital-biology/workspace/"
HUB = WORKSPACE + "research-2027/"
HUB_TITLE = "行业研究专题｜生命科学与AI制药"
MOLECULES = WORKSPACE + "anticancer-molecules-72/"
JPM = "/digital-biology/deals/analysis/jpm27/?lang=zh"


class StaticPage(HTMLParser):
    """Read the generated HTML without executing scripts or expanding templates."""

    VOID = set("area base br col embed hr img input link meta param source track wbr".split())

    def __init__(self, path):
        super().__init__()
        self.tree = TreeBuilder()
        self.feed((SITE / path.lstrip("/") / "index.html").read_text(encoding="utf-8"))
        self.close()
        self.root = self.tree.close()

    def handle_starttag(self, tag, attrs):
        self.tree.start(tag, {key: value or "" for key, value in attrs})
        if tag in self.VOID:
            self.tree.end(tag)

    def handle_endtag(self, tag):
        if tag not in self.VOID:
            self.tree.end(tag)

    def handle_data(self, text):
        self.tree.data(text)


def text(node):
    return " ".join(" ".join(node.itertext()).split())


class WorkspaceTests(unittest.TestCase):
    def test_matching_static_directories(self):
        directories = []
        destinations = {
            "cofold": {WORKSPACE + "cofold/" + part for part in
                       ("", "evaluation/", "deep-dive/", "learn/", "architecture/")},
            "industry-research": {HUB, MOLECULES, JPM},
        }
        for path, container, heading, subheading in (
            ("/", "workspace", "h2", "h3"), (WORKSPACE, "projects", "h1", "h2")
        ):
            with self.subTest(path=path):
                page = StaticPage(path).root
                directory, = page.findall(".//*[@data-workspace-directory]")
                self.assertIs(page.find(f".//*[@id='{container}']//*[@data-workspace-directory]"), directory)
                self.assertIsNone(page.find(".//template//*[@data-workspace-directory]"))
                self.assertIsNone(page.find(".//*[@hidden]//*[@data-workspace-directory]"))
                self.assertNotIn("hidden", directory.attrib)
                self.assertEqual(text(directory.find(".//" + heading)), "Digital Biology Workspace")
                topics = directory.findall(".//*[@data-workspace-topic]")
                self.assertEqual(page.findall(".//*[@data-workspace-topic]"), topics)
                self.assertEqual([item.get("data-workspace-topic") for item in topics], list(destinations))
                self.assertEqual([text(item.find(".//" + subheading)) for item in topics],
                                 ["多模型共折叠评估工作台", HUB_TITLE])
                for item in topics:
                    links = {a.get("href") for a in item.iter("a")}
                    self.assertEqual(links, destinations[item.get("data-workspace-topic")])
                urls = [a.get("href") for a in directory.iter("a")]
                self.assertEqual(len(set(urls)), 8)
                directories.append((text(directory), urls))
                css = sha256((SITE / "workspace-directory.css").read_bytes()).hexdigest()[:12]
                self.assertIsNotNone(page.find(f".//link[@href='/workspace-directory.css?v={css}']"))
        self.assertEqual(len(directories), 2)
        self.assertEqual(directories[0], directories[1])

    def test_industry_research_catalog(self):
        hub = StaticPage(HUB).root
        self.assertEqual(text(hub.find(".//title")), HUB_TITLE)
        self.assertEqual(text(hub.find(".//h1")), HUB_TITLE)
        expected = {
            "clinical-watch-2027": "/digital-biology/deals/clinical-watch-2027/",
            "biomni-swarm-zh": "/digital-biology/biomni-swarm-zh/",
            "ai-discovered-zh": "/digital-biology/ai-discovered-zh/",
            "pairformer-zh": "/digital-biology/pairformer-zh/",
            "anticancer-molecules-72": MOLECULES,
            "wanwu-e265": WORKSPACE + "wanwu-e265/",
            "ai-pharma-infrastructure-2027": WORKSPACE + "ai-pharma-infrastructure-2027/",
            "jpm27": JPM,
        }
        source = ROOT / "editorial/digital-biology/research-notes/research-2027.json"
        entries = json.loads(source.read_text())["entries"]
        self.assertCountEqual([entry["id"] for entry in entries], expected)
        self.assertCountEqual([card.get("id") for card in hub.iter("article")], expected)
        links = [a.get("href") for a in hub.iter("a")]
        for entry in entries:
            key = entry["id"]
            with self.subTest(topic=key):
                card = hub.find(f".//article[@id='{key}']")
                title = card.find(".//h3/a")
                self.assertEqual(text(title), entry["title"])
                self.assertEqual(title.get("href"), expected[key])
                self.assertEqual(links.count(expected[key]), 1)
                self.assertTrue((SITE / urlsplit(expected[key]).path.lstrip("/") / "index.html").is_file())
                self.assertEqual(card.find(".//time").get("datetime"), entry["date"])
                self.assertIn(entry["summary"], text(card))
        replay = "https://biomni.phylo.bio/replay/share_e0967dcbdf52481e8ce09892bf190be8"
        self.assertEqual(links.count(replay), 1)
        self.assertIsNotNone(hub.find(f".//article[@id='biomni-swarm-zh']//a[@href='{replay}']"))

    def test_legacy_projects_keep_their_study_links_and_media(self):
        workspace = StaticPage(WORKSPACE).root
        library, = workspace.findall(".//template[@id='project-library']")
        projects = library.findall(".//article[@data-project]")
        self.assertEqual(workspace.findall(".//*[@data-project]"), projects)
        self.assertEqual([item.get("data-project") for item in projects], ["rfd4", "openmm", "cardiac-eam"])
        for item in projects:
            key = item.get("data-project")
            with self.subTest(project=key):
                urls = {urljoin(WORKSPACE, el.get(attr)) for el in item.iter()
                        for attr in ("href", "poster", "data-poster", "src") if el.get(attr)}
                self.assertIn(WORKSPACE + "#" + key, urls)
                self.assertTrue(any(url.startswith("/demos/") for url in urls))
                self.assertTrue(any(url.startswith("https://github.com/") for url in urls))
                media = [urlsplit(url) for url in urls if url.startswith("/assets/demos/")]
                self.assertEqual(len(media), 3)
                for asset in media:
                    data = (SITE / asset.path.lstrip("/")).read_bytes()
                    self.assertEqual(asset.query, "v=" + sha256(data).hexdigest()[:12])

    def test_projects_and_courses_have_separate_homes(self):
        homepage = StaticPage("/").root
        workspace = StaticPage(WORKSPACE).root
        self.assertIsNotNone(homepage.find(f".//a[@href='{WORKSPACE}']"))
        self.assertIsNotNone(homepage.find(".//*[@id='demos']"))
        self.assertIsNone(workspace.find(".//a[@href='/digital-biology/course/']"))
        self.assertNotIn("Industry intelligence", text(workspace))
