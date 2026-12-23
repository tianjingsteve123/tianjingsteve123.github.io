"""Check the two public entrances to the Digital Biology Workspace."""
from hashlib import sha256
from html.parser import HTMLParser
from pathlib import Path
import unittest
from urllib.parse import urljoin, urlsplit

SITE = Path(__file__).resolve().parents[1] / "site"
WORKSPACE = "/digital-biology/workspace/"


class ProjectLinks(HTMLParser):
    """Collect each project's public URLs, including versioned media."""

    def __init__(self, path):
        super().__init__()
        self.base = path
        self.projects = {}
        self.current = None
        self.feed((SITE / path.lstrip("/") / "index.html").read_text(encoding="utf-8"))

    def handle_starttag(self, tag, attrs):
        fields = dict(attrs)
        if tag == "li" and fields.get("class") == "demo" or tag == "article" and "data-project" in fields:
            self.current = tag
            self.project = set()
        if self.current:
            for key in ("href", "poster", "data-poster", "src"):
                if key in fields:
                    self.project.add(urljoin(self.base, fields[key]))

    def handle_endtag(self, tag):
        if tag == self.current:
            evidence, = [url for url in self.project if url.startswith(WORKSPACE + "#")]
            self.projects[evidence] = self.project
            self.current = None


class WorkspaceTests(unittest.TestCase):
    def test_homepage_and_workspace_share_projects(self):
        projects = ProjectLinks(WORKSPACE).projects
        self.assertEqual(list(projects), [WORKSPACE + "#" + name
                                         for name in ("rfd4", "openmm", "cardiac-eam")])
        home = ProjectLinks("/").projects
        self.assertEqual(list(home), list(projects))
        for key, urls in projects.items():
            with self.subTest(project=key):
                self.assertTrue(urls <= home[key], urls - home[key])
                self.assertTrue(any(url.startswith("/demos/") for url in urls))
                self.assertTrue(any(url.startswith("https://github.com/") for url in urls))
                media = [urlsplit(url) for url in urls if url.startswith("/assets/demos/")]
                self.assertEqual(len(media), 3)
                for asset in media:
                    data = (SITE / asset.path.lstrip("/")).read_bytes()
                    self.assertEqual(asset.query, "v=" + sha256(data).hexdigest()[:12])

    def test_projects_and_courses_have_separate_homes(self):
        homepage = (SITE / "index.html").read_text()
        workspace = (SITE / WORKSPACE.lstrip("/") / "index.html").read_text()
        self.assertIn('href="/digital-biology/workspace/">Digital Biology Workspace</a>', homepage)
        self.assertIn('id="demos"', homepage)
        self.assertIn('<h1>Digital Biology Workspace</h1>', workspace)
        self.assertNotIn('/digital-biology/course/', workspace)
        self.assertNotIn('Industry intelligence', workspace)
