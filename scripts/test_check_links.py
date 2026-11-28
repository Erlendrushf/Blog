import tempfile
import unittest
from pathlib import Path

from check_links import check_links


class LinkChecksTest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        (self.root / "post").mkdir()
        (self.root / "post" / "index.html").write_text('<h1 id="section">Title</h1>', encoding="utf-8")
        (self.root / "image.webp").write_bytes(b"image")

    def check(self, markup):
        (self.root / "index.html").write_text(markup, encoding="utf-8")
        return check_links(self.root)

    def test_existing_paths_fragments_and_srcset_pass(self):
        self.assertEqual(self.check(
            '<a href="/post/?q=1#section">Post</a>'
            '<a href="https://www.errush.org/post/#section">Canonical</a>'
            '<source srcset="/image.webp 320w, /image.webp 720w">'
        ), [])

    def test_missing_page_and_fragment_fail(self):
        issues = self.check('<a href="/missing/">Missing</a><a href="/post/#Section">Anchor</a>')
        self.assertEqual(len(issues), 2)
        self.assertTrue(any("target is missing" in issue for issue in issues))
        self.assertTrue(any("fragment is missing" in issue for issue in issues))

    def test_external_and_non_http_links_are_skipped(self):
        self.assertEqual(self.check(
            '<a href="https://example.com/not-found">External</a>'
            '<a href="mailto:test@example.com">Mail</a>'
        ), [])

    def test_missing_responsive_asset_fails(self):
        issues = self.check('<img src="/image.webp" srcset="/missing.webp 320w">')
        self.assertEqual(len(issues), 1)
        self.assertIn("/missing.webp", issues[0])

    def test_encoded_paths_and_fragment(self):
        (self.root / "post" / "index.html").write_text('<h1 id="two words">Title</h1>', encoding="utf-8")
        self.assertEqual(self.check('<a href="/%70ost/#two%20words">Post</a>'), [])


if __name__ == "__main__":
    unittest.main()
