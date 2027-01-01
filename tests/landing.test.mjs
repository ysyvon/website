import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

test("landing links, identity and local assets", async () => {
  const html = await readFile(resolve(root, "index.html"), "utf8");
  assert.match(html, /I'm Ys Goldt\. Author, independent publisher/);
  assert.doesNotMatch(html, /<h1\b|venture-links|nmu-wordmark/);
  assert.match(html, /Strange and tender fiction spanning historical romance, speculative fiction, and fantasy\./);
  assert.match(html, /<!-- substack-card:start -->[\s\S]*href="https:\/\/ysgoldt\.substack\.com\/p\/[^\"]+"[\s\S]*<!-- substack-card:end -->/);
  assert.doesNotMatch(html, /<footer\b|<p class="page-subtitle"/);
  for (const href of ["./books/index.html", "./coming-soon.html"]) {
    assert.ok(html.includes(`href="${href}"`), href);
  }
  for (const page of ["index.html", "books/index.html"]) {
    const source = await readFile(resolve(root, page), "utf8");
    // Ignore commented-out markup when checking the rendered page.
    const rendered = source.replace(/<!--[\s\S]*?-->/g, "");
    for (const [, href] of rendered.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
      const url = new URL(href, `https://ysgoldt.com/${page}`);
      if (url.origin !== "https://ysgoldt.com") continue;
      const path = decodeURIComponent(url.pathname);
      const file = path.endsWith("/") ? `${path}index.html` : path === "/books" ? "/books/index.html" : path;
      await access(resolve(root, file.slice(1)));
    }
  }
});

test("storefront metadata and fonts retain their destinations", async () => {
  const books = await readFile(resolve(root, "books/index.html"), "utf8");
  assert.match(books, /rel="canonical" href="https:\/\/ysgoldt\.com\/books\/"/);
  assert.match(books, /"@id": "https:\/\/ysgoldt\.com\/books\/#books"/);
  assert.match(books, /href="\.\.\/books\/index\.html" aria-label="Books by Ys Goldt"/);
  assert.equal(books.match(/class="books-grid-card"/g)?.length, 5);
  const css = await readFile(resolve(root, "landing.css"), "utf8");
  assert.match(css, /font-family: Georgia, "Times New Roman", serif/);
  for (const [, url] of css.matchAll(/url\("([^"]+)"\)/g)) await access(resolve(root, url));
});
