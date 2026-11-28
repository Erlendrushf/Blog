#!/usr/bin/env python3
"""Check the generated production site before it is deployed."""

import json
import sys
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse


ROOT = Path(__file__).resolve().parents[1]
BASE_URL = "https://www.errush.org/"
SITEMAP_NS = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}


class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.meta = {}
        self.canonical = None
        self.local_assets = []
        self.article = None
        self.articles = []

    def handle_starttag(self, tag, attributes):
        attrs = dict(attributes)
        if tag == "img":
            for dimension in ("width", "height"):
                if dimension in attrs:
                    value = attrs[dimension] or ""
                    if not value.isascii() or not value.isdigit() or int(value) <= 0:
                        raise ValueError(f"Invalid image {dimension}: {value!r}")
        if tag == "meta":
            key = attrs.get("name") or attrs.get("property")
            if key:
                self.meta[key] = attrs.get("content", "")
        if tag == "link" and attrs.get("rel") == "canonical":
            self.canonical = attrs.get("href")
        if tag in ("img", "script", "link"):
            url = attrs.get("src") or attrs.get("href", "")
            if url.startswith("/") and not url.startswith("//"):
                self.local_assets.append(urlparse(url).path)
            elif url.startswith(BASE_URL) and (
                tag != "link" or set(attrs.get("rel", "").split()) & {"stylesheet", "icon"}
            ):
                self.local_assets.append(urlparse(url).path)
        if tag == "source":
            for candidate in attrs.get("srcset", "").split(","):
                url = candidate.strip().split(" ")[0]
                if url.startswith("/") and not url.startswith("//"):
                    self.local_assets.append(urlparse(url).path)
        if tag == "article":
            self.article = {"links": [], "pre": False, "text": []}
        elif self.article is not None:
            if tag == "a":
                self.article["links"].append(attrs.get("href", ""))
            elif tag == "pre":
                self.article["pre"] = True

    def handle_data(self, data):
        if self.article is not None:
            self.article["text"].append(data)

    def handle_endtag(self, tag):
        if tag == "article" and self.article is not None:
            self.articles.append(self.article)
            self.article = None


def read_page(path):
    page = Page()
    page.feed(path.read_text(encoding="utf-8"))
    return page


def check_urls(urls, label):
    if not urls:
        raise ValueError(f"{label} contains no URLs")
    for url in urls:
        if not url or not url.startswith(BASE_URL):
            raise ValueError(f"{label} contains a non-production URL: {url!r}")


def check_cache_config(config):
    headers = config.get("globalHeaders", {})
    if headers.get("Cache-Control") != "public, max-age=0, must-revalidate":
        raise ValueError("SWA cache policy must revalidate mutable content")
    if config.get("routes"):
        raise ValueError("Unexpected SWA routes may override the cache policy")


def validate_site(output):
    home = read_page(output / "index.html")
    if not home.meta.get("description", "").strip():
        raise ValueError("Homepage description is empty")
    if home.meta.get("og:url") != BASE_URL:
        raise ValueError("Homepage Open Graph URL is incorrect")
    if home.canonical != BASE_URL:
        raise ValueError("Homepage canonical URL is incorrect")

    for asset in home.local_assets:
        if not (output / asset.lstrip("/")).is_file():
            raise ValueError(f"Homepage asset is missing: {asset}")

    search_index = json.loads((output / "index.json").read_text(encoding="utf-8"))
    if not isinstance(search_index, list):
        raise ValueError("Search index is not a list")
    index_urls = [item["permalink"] for item in search_index]
    check_urls(index_urls, "Search index")
    for source in sorted((ROOT / "content" / "Blogposts").glob("*.md")):
        slug = source.stem.lower()
        if f"{BASE_URL}blogposts/{slug}/" not in index_urls:
            raise ValueError(f"Article missing from search index: {source.name}")
        article = read_page(output / "blogposts" / slug / "index.html")
        if not article.meta.get("description", "").strip():
            raise ValueError(f"Article description is empty: {source.name}")
        if article.meta.get("og:url") != f"{BASE_URL}blogposts/{slug}/":
            raise ValueError(f"Article Open Graph URL is incorrect: {source.name}")
        if article.canonical != f"{BASE_URL}blogposts/{slug}/":
            raise ValueError(f"Article canonical URL is incorrect: {source.name}")
        for asset in article.local_assets:
            if not (output / asset.lstrip("/")).is_file():
                raise ValueError(f"Article asset is missing: {source.name}: {asset}")

    cards = [
        item for item in home.articles
        if any(link in {
            "/blogposts/cost-optmization-in-the-wild/",
            BASE_URL + "blogposts/cost-optmization-in-the-wild/",
        } for link in item["links"])
    ]
    if len(cards) != 1 or cards[0]["pre"] or len(" ".join(cards[0]["text"])) > 1000:
        raise ValueError("Cost optimization homepage card is missing or too long")

    sitemap = ET.parse(output / "sitemap.xml")
    check_urls([node.text for node in sitemap.findall(".//s:loc", SITEMAP_NS)], "Sitemap")
    rss = ET.parse(output / "index.xml")
    check_urls([node.text for node in rss.findall("./channel/item/link")], "RSS")
    check_urls([node.text for node in rss.findall("./channel/item/guid")], "RSS GUIDs")

    config = json.loads((output / "staticwebapp.config.json").read_text(encoding="utf-8"))
    check_cache_config(config)
    override = config.get("responseOverrides", {}).get("404", {})
    if override.get("rewrite") != "/404.html" or override.get("statusCode", 404) != 404:
        raise ValueError("SWA configuration does not preserve the custom 404 response")
    if "navigationFallback" in config:
        raise ValueError("Unexpected navigation fallback could mask missing pages")
    if "Page not found" not in (output / "404.html").read_text(encoding="utf-8"):
        raise ValueError("Custom 404 page is missing")

    for image in (ROOT / "static" / "img").rglob("*"):
        if image.is_file() and not (output / "img" / image.relative_to(ROOT / "static" / "img")).is_file():
            raise ValueError(f"Legacy image is missing: {image.name}")


def main():
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python3 scripts/check_site.py <build-output-directory>")
    try:
        validate_site(Path(sys.argv[1]))
    except (OSError, ValueError, ET.ParseError) as error:
        raise SystemExit(f"Site validation failed: {error}") from error
    print("Site artifact validation passed")


if __name__ == "__main__":
    main()
