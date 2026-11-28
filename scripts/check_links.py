#!/usr/bin/env python3
"""Check same-site HTML links and assets without accessing the network."""

import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit

from check_site import BASE_URL


class Links(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.ids = set()
        self.urls = []
        self.base = None

    def handle_starttag(self, tag, attributes):
        attrs = dict(attributes)
        if attrs.get("id"):
            self.ids.add(attrs["id"])
        if tag == "a" and attrs.get("name"):
            self.ids.add(attrs["name"])
        if tag == "base" and attrs.get("href") and self.base is None:
            self.base = attrs["href"]
        keys = {
            "a": ("href",), "link": ("href",), "img": ("src",),
            "source": ("src",), "script": ("src",), "video": ("src", "poster"),
            "audio": ("src",), "iframe": ("src",),
        }.get(tag, ())
        self.urls.extend(attrs[key] for key in keys if attrs.get(key))
        if tag in ("img", "source") and attrs.get("srcset"):
            self.urls.extend(candidate.strip().split()[0] for candidate in attrs["srcset"].split(",") if candidate.strip())


def check_links(output):
    root = Path(output).resolve()
    pages = {}
    for path in root.rglob("*.html"):
        page = Links()
        page.feed(path.read_text(encoding="utf-8"))
        pages[path.resolve()] = page
    issues = []
    origin = urlsplit(BASE_URL)
    for path, page in pages.items():
        relative = path.relative_to(root).as_posix()
        page_url = urljoin(BASE_URL, relative[:-10] if relative.endswith("index.html") else relative)
        base = urljoin(page_url, page.base) if page.base else page_url
        for link in page.urls:
            url = urlsplit(urljoin(base, link))
            if url.scheme not in ("http", "https") or url.hostname != origin.hostname:
                continue
            destination = (root / unquote(url.path).lstrip("/")).resolve()
            if not destination.is_relative_to(root):
                issues.append(f"{relative}: {link}: target escapes site root")
                continue
            if destination.is_dir():
                destination = destination / "index.html"
            if not destination.is_file():
                issues.append(f"{relative}: {link}: target is missing")
            elif url.fragment and destination in pages and unquote(url.fragment) not in pages[destination].ids:
                issues.append(f"{relative}: {link}: fragment is missing")
    return issues


def main():
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python3 scripts/check_links.py <build-output-directory>")
    root = Path(sys.argv[1])
    if not (root / "index.html").is_file():
        raise SystemExit(f"Site homepage is missing: {root}")
    issues = check_links(root)
    if issues:
        raise SystemExit("Internal link validation failed:\n" + "\n".join(issues))
    print("Internal link validation passed")


if __name__ == "__main__":
    main()
