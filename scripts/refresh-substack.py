"""Update only the homepage Substack card from the publication's public RSS feed."""

import argparse
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from html import escape
from html.parser import HTMLParser
from pathlib import Path
import re
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET

FEED = "https://ysgoldt.substack.com/feed"
START = "<!-- substack-card:start -->"
END = "<!-- substack-card:end -->"
IMAGE_HOSTS = {"substackcdn.com", "substack-post-media.s3.amazonaws.com"}


class PlainText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []

    def handle_data(self, data):
        self.parts.append(data)


def text(value):
    parser = PlainText()
    parser.feed(value or "")
    return " ".join(" ".join(parser.parts).split())


def published(item):
    date = parsedate_to_datetime(item.findtext("pubDate", ""))
    return date.replace(tzinfo=date.tzinfo or timezone.utc)


def update(homepage, feed):
    items = ET.fromstring(feed).findall("./channel/item")
    if not items:
        raise ValueError("Substack feed contains no posts")
    item = max(items, key=published)
    title = text(item.findtext("title"))
    description = text(item.findtext("description"))
    link = (item.findtext("link") or "").strip()
    url = urlsplit(link)
    if not title or url.scheme != "https" or url.netloc != "ysgoldt.substack.com" or not url.path.startswith("/p/"):
        raise ValueError("Feed has an invalid post title or URL")
    if len(description) > 280:
        description = description[:277].rsplit(" ", 1)[0] + "…"
    image = ""
    for enclosure in item.findall("enclosure"):
        candidate = enclosure.get("url", "")
        image_url = urlsplit(candidate)
        if enclosure.get("type", "").startswith("image/") and image_url.scheme == "https" and image_url.netloc in IMAGE_HOSTS:
            image = candidate
            break
    image_markup = (
        f'<img class="card-image" src="{escape(image, quote=True)}" alt="" width="150" height="150" loading="lazy">'
        if image else '<span class="card-image card-image-placeholder" aria-hidden="true">SUBSTACK</span>'
    )
    card = f'''{START}
        <a class="editorial-card substack-feature" href="{escape(link, quote=True)}" target="_blank" rel="noopener noreferrer" aria-label="{escape('Read ' + title + ' on Substack', quote=True)}">
          {image_markup}
          <span class="feature-copy">
            <span class="feature-kicker">ON <span>SUBSTACK</span></span>
            <span class="feature-title">{escape(title)}</span>
            <span class="feature-description">{escape(description)}</span>
            <span class="feature-link">Read the latest post <span aria-hidden="true">→</span></span>
          </span>
        </a>
        {END}'''
    original = homepage.read_text()
    pattern = re.compile(re.escape(START) + r".*?" + re.escape(END), re.DOTALL)
    if len(pattern.findall(original)) != 1:
        raise ValueError("Expected exactly one marked Substack card")
    updated = pattern.sub(lambda match: card, original, count=1)
    if updated != original:
        homepage.write_text(updated)
    print(f"Substack card: {title} ({link})")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("homepage", type=Path)
    parser.add_argument("--feed-file", type=Path, help="Use a saved feed for local verification")
    args = parser.parse_args()
    if args.feed_file:
        feed = args.feed_file.read_bytes()
    else:
        request = Request(FEED, headers={"User-Agent": "YsGoldtHomepage/1.0"})
        with urlopen(request, timeout=30) as response:
            feed = response.read(5_000_001)
        if len(feed) > 5_000_000:
            raise ValueError("Feed exceeds size limit")
    update(args.homepage, feed)


if __name__ == "__main__":
    main()
