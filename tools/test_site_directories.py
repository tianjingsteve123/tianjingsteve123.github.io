"""Check that public directories expose real dated records and survive fetch failure."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import render_biology_weekly as biology
from render_site_directories import edition_directory


class DirectoryTests(unittest.TestCase):
    def test_archive_only_links_published_paths_and_combines_subjects(self):
        paths = ['digital-biology/daily/2026-12-15/index.html',
                 'digital-biology/daily/2026-12-31/index.html',
                 'digital-biology/deals/2026-12-31/index.html',
                 'editorial/digital-biology/deals/2027-01-02.json']
        html = edition_directory(Path('/unused'), paths)
        self.assertLess(html.index('datetime="2026-12-31"'), html.index('datetime="2026-12-15"'))
        self.assertEqual(html.count('<li>'), 2)
        self.assertEqual(html.count('datetime="2026-12-31"'), 2)  # latest label + one combined row
        self.assertNotIn('2027-01-02', html)
        self.assertIn('/digital-biology/deals/2026-12-31/', html)

    def test_latest_lesson_uses_approved_manifest_and_real_permalink(self):
        with TemporaryDirectory() as directory:
            site = Path(directory)
            (site / 'course').mkdir()
            row = dict(title='Test & learn', objective='Trace <representations>', date='2026-12-26',
                       pillar='Training', estimated_minutes=15, approval_status='approved',
                       content_sha256='a' * 64, href='lessons/2026-12-26-aaaaaaaaaaaaaaaa.html')
            path = site / 'course/current.json'
            path.write_text(json.dumps({'current': row}))
            with patch.object(biology, 'SITE', site):
                html = biology.current_lesson_summary()
                self.assertIn('Test &amp; learn', html)
                self.assertIn('Trace &lt;representations&gt;', html)
                self.assertIn('/digital-biology/course/lessons/2026-12-26-aaaaaaaaaaaaaaaa.html', html)
                self.assertNotIn('#lab/lesson', html)
                row['approval_status'] = 'draft'
                path.write_text(json.dumps({'current': row}))
                with self.assertRaises(ValueError):
                    biology.current_lesson_summary()


if __name__ == '__main__':
    unittest.main()
