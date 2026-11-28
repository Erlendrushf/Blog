import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from check_site import BASE_URL, Page, check_cache_config, check_urls, validate_site


class SiteChecksTest(unittest.TestCase):
    def test_urls_reject_relative_or_wrong_host(self):
        check_urls([BASE_URL, BASE_URL + "blogposts/example/"], "Test")
        for urls in ([], ["/blogposts/example/"], ["https://example.com/"]):
            with self.subTest(urls=urls), self.assertRaises(ValueError):
                check_urls(urls, "Test")

    def test_page_extracts_assets_and_code_from_article(self):
        page = Page()
        page.feed(
            '<meta name=description content="Example">'
            '<link rel=canonical href="https://www.errush.org/example/">'
            '<img src="/img/example.png">'
            '<article><a href="/blogposts/example/">Example</a><pre>code</pre></article>'
        )
        self.assertEqual(page.meta["description"], "Example")
        self.assertEqual(page.canonical, "https://www.errush.org/example/")
        self.assertEqual(page.local_assets, ["/img/example.png"])
        self.assertEqual(page.articles[0]["links"], ["/blogposts/example/"])
        self.assertTrue(page.articles[0]["pre"])

    def test_source_candidates_are_checked(self):
        page = Page()
        page.feed('<source srcset="/one.webp 360w, /two.webp 720w">')
        self.assertEqual(page.local_assets, ["/one.webp", "/two.webp"])

    def test_image_dimensions_must_be_positive_integers(self):
        page = Page()
        page.feed('<img src="/image.png" width="1003" height="557">')
        with self.assertRaisesRegex(ValueError, "Invalid image width"):
            page.feed('<img src="/image.png" width="ϫ">')

    def test_cache_rules_cannot_override_revalidation(self):
        headers = {"Cache-Control": "public, max-age=0, must-revalidate"}
        check_cache_config({"globalHeaders": headers})
        with self.assertRaisesRegex(ValueError, "routes"):
            check_cache_config({"globalHeaders": headers, "routes": [{"route": "/*"}]})
        with self.assertRaisesRegex(ValueError, "cache policy"):
            check_cache_config({"globalHeaders": {"Cache-Control": "public, max-age=31536000, immutable"}})


class ArtifactChecksTest(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        root = Path(self.temporary.name)
        self.output = root / "output"
        self.output.mkdir()
        content = root / "content" / "Blogposts"
        content.mkdir(parents=True)
        (content / "example.md").write_text("", encoding="utf-8")
        self.addCleanup(patch.stopall)
        patch("check_site.ROOT", root).start()
        (self.output / "index.html").write_text(
            '<meta name=description content="Home">'
            f'<meta property="og:url" content="{BASE_URL}">'
            f'<link rel=canonical href="{BASE_URL}">'
            '<article><a href="/blogposts/cost-optmization-in-the-wild/">'
            "Cost optimization</a></article>",
            encoding="utf-8",
        )
        article = self.output / "blogposts" / "example"
        article.mkdir(parents=True)
        (article / "index.html").write_text(
            '<meta name=description content="Article">'
            f'<meta property="og:url" content="{BASE_URL}blogposts/example/">'
            f'<link rel=canonical href="{BASE_URL}blogposts/example/">',
            encoding="utf-8",
        )
        (self.output / "sitemap.xml").write_text(
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
            f"<url><loc>{BASE_URL}</loc></url></urlset>",
            encoding="utf-8",
        )
        (self.output / "index.xml").write_text(
            f"<rss><channel><item><link>{BASE_URL}</link>"
            f"<guid>{BASE_URL}</guid></item></channel></rss>",
            encoding="utf-8",
        )
        (self.output / "index.json").write_text(
            json.dumps([{"permalink": BASE_URL + "blogposts/example/"}]), encoding="utf-8"
        )
        (self.output / "staticwebapp.config.json").write_text(
            json.dumps({"globalHeaders": {"Cache-Control": "public, max-age=0, must-revalidate"},
                        "responseOverrides": {"404": {"rewrite": "/404.html"}}}),
            encoding="utf-8",
        )
        (self.output / "404.html").write_text("Page not found", encoding="utf-8")

    def test_valid_artifact_passes(self):
        validate_site(self.output)

    def test_missing_asset_fails(self):
        with (self.output / "index.html").open("a", encoding="utf-8") as page:
            page.write('<img src="/missing.png">')
        with self.assertRaisesRegex(ValueError, "asset is missing"):
            validate_site(self.output)

    def test_absolute_production_card_link_passes(self):
        index = self.output / "index.html"
        index.write_text(
            index.read_text(encoding="utf-8").replace(
                'href="/blogposts/cost-optmization-in-the-wild/"',
                f'href="{BASE_URL}blogposts/cost-optmization-in-the-wild/"',
            ),
            encoding="utf-8",
        )
        validate_site(self.output)

    def test_absolute_external_card_link_fails(self):
        index = self.output / "index.html"
        index.write_text(
            index.read_text(encoding="utf-8").replace(
                'href="/blogposts/cost-optmization-in-the-wild/"',
                'href="https://example.com/blogposts/cost-optmization-in-the-wild/"',
            ),
            encoding="utf-8",
        )
        with self.assertRaisesRegex(ValueError, "homepage card"):
            validate_site(self.output)

    def test_missing_absolute_production_asset_fails(self):
        with (self.output / "index.html").open("a", encoding="utf-8") as page:
            page.write(f'<img src="{BASE_URL}missing.png">')
        with self.assertRaisesRegex(ValueError, "asset is missing"):
            validate_site(self.output)

    def test_incorrect_404_status_fails(self):
        (self.output / "staticwebapp.config.json").write_text(
            json.dumps({"globalHeaders": {"Cache-Control": "public, max-age=0, must-revalidate"},
                        "responseOverrides": {"404": {"rewrite": "/404.html", "statusCode": 200}}}),
            encoding="utf-8",
        )
        with self.assertRaisesRegex(ValueError, "404 response"):
            validate_site(self.output)

    def test_missing_article_from_search_fails(self):
        (self.output / "index.json").write_text(
            json.dumps([{"permalink": BASE_URL + "other/"}]), encoding="utf-8"
        )
        with self.assertRaisesRegex(ValueError, "missing from search"):
            validate_site(self.output)

    def test_missing_responsive_candidate_fails(self):
        with (self.output / "index.html").open("a", encoding="utf-8") as page:
            page.write('<picture><source srcset="/missing.webp 720w"></picture>')
        with self.assertRaisesRegex(ValueError, "asset is missing"):
            validate_site(self.output)

    def test_missing_legacy_image_fails(self):
        image_dir = self.output.parent / "static" / "img"
        image_dir.mkdir(parents=True)
        (image_dir / "original.png").write_bytes(b"image")
        with self.assertRaisesRegex(ValueError, "Legacy image is missing"):
            validate_site(self.output)


if __name__ == "__main__":
    unittest.main()
