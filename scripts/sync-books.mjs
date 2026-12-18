import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { bookGraph, catalogue, escapeHtml, itemList, jsonLd, localHref, pressCard, replaceGeneratedBlock, validateCatalogue } from "./book-catalogue.mjs";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const check = process.argv.includes("--check");
validateCatalogue();

async function update(file, transform) {
  const path = resolve(root, file);
  const current = await readFile(path, "utf8");
  const next = transform(current);
  if (check) {
    if (current !== next) throw new Error(`${file} is out of sync with books.json`);
  } else if (current !== next) {
    await writeFile(path, next);
  }
}

const homeGraph = jsonLd([
  { "@type": "WebSite", "@id": "https://ysgoldt.com/#website", url: "https://ysgoldt.com/", name: "Ys Goldt", inLanguage: "en", author: { "@id": catalogue.author.id } },
  { "@type": "Person", "@id": catalogue.author.id, name: catalogue.author.name, url: catalogue.author.url },
  itemList(),
]);

const storefrontBooks = catalogue.works
  .filter((work) => work.status === "published" && work.image)
  .sort((a, b) => (b.storefrontPriority ?? 0) - (a.storefrontPriority ?? 0));
const catalogGrid = `<div class="books-grid">\n${storefrontBooks.map((work) => {
  const href = escapeHtml(localHref(work.canonicalUrl, "/index.html").replace(/\/$/, "/index.html"));
  const cover = escapeHtml(localHref(work.image, "/index.html"));
  return `  <article class="books-grid-card">
    <a class="books-grid-card-link" href="${href}">
      <img src="${cover}" alt="Cover of ${escapeHtml(work.title)} by Ys Goldt" width="${work.imageWidth}" height="${work.imageHeight}" loading="lazy">
      <h2>${escapeHtml(work.title)}</h2>
    </a>
  </article>`;
}).join("\n")}\n</div>`;

for (const file of ["books.html"]) {
  await update(file, (html) => replaceGeneratedBlock(replaceGeneratedBlock(html, "page-jsonld", homeGraph), "catalog-grid", catalogGrid));
}

// GitHub Pages serves the clean /books/ route from this directory. Rebase the
// legacy root-level storefront's local links and assets for the directory.
const storefront = await readFile(resolve(root, "books.html"), "utf8");
const directoryStorefront = storefront
  .replace(/\b(href|src)="([^"]+)"/g, (match, attr, url) => {
    if (/^(?:[a-z][a-z\d+.-]*:|\/|#)/i.test(url)) return match;
    return `${attr}="../${url.replace(/^\.\//, "")}"`;
  })
  .replace('href="../books.html" aria-current="page">Books', 'href="./index.html" aria-current="page">Books');
const directoryPath = resolve(root, "books/index.html");
if (check) {
  if (await readFile(directoryPath, "utf8") !== directoryStorefront) throw new Error("books/index.html is out of sync with books.html");
} else {
  await writeFile(directoryPath, directoryStorefront);
}

const authorGraph = jsonLd([{
  "@type": "Person", "@id": catalogue.author.id, name: catalogue.author.name, url: catalogue.author.url,
  mainEntityOfPage: catalogue.author.url, image: "https://ysgoldt.com/assets/YsGoldt_AuthorPhoto.jpg",
  jobTitle: ["Writer", "Artist", "Editor"],
  description: "Ys Goldt is a multidisciplinary writer and artist working across fiction, interactive media, design, and performance.",
  sameAs: catalogue.author.sameAs,
  knowsAbout: ["Literary fiction", "Historical fiction", "Speculative fiction", "Interactive storytelling"],
  affiliation: { "@type": "Organization", name: "Nachtljocht", url: "https://www.nachtljocht.com/" },
}]);
await update("about.html", (html) => replaceGeneratedBlock(html, "page-jsonld", authorGraph));

const announced = ["if-not-heaven", "where-neither-of-us-ends", "how-long-things-hold"].map((id) => catalogue.works.find((work) => work.id === id));
await update("coming-soon.html", (html) => {
  let next = replaceGeneratedBlock(html, "page-jsonld", jsonLd(announced.flatMap(bookGraph)));
  for (const work of announced) {
    next = replaceGeneratedBlock(next, `${work.id}-title-facts`, "");
    const heading = new RegExp(`<h2 class="forthcoming-title" id="${work.id}-title"><em>[^<]*<\\/em><\\/h2>`);
    next = next.replace(heading, `<h2 class="forthcoming-title" id="${work.id}-title"><em>${escapeHtml(work.title)}</em></h2>`);
    const cardStart = next.lastIndexOf('<article class="forthcoming-book">', next.indexOf(`id="${work.id}-title"`));
    const cardEnd = next.indexOf('</article>', cardStart) + '</article>'.length;
    const card = next.slice(cardStart, cardEnd).replace(/<img class="forthcoming-cover"[^>]*>/, `<img class="forthcoming-cover" src="${escapeHtml(localHref(work.image, "/coming-soon.html"))}" alt="Cover of ${escapeHtml(work.title)} by Ys Goldt" width="${work.imageWidth}" height="${work.imageHeight}">`);
    next = next.slice(0, cardStart) + card + next.slice(cardEnd);
  }
  const featured = announced[0];
  for (const kind of ["og", "twitter"]) {
    const property = kind === "og" ? "property" : "name";
    next = next.replace(new RegExp(`<meta ${property}="${kind}:image" content="[^"]*">`), `<meta ${property}="${kind}:image" content="${escapeHtml(featured.image)}">`);
    next = next.replace(new RegExp(`<meta ${property}="${kind}:image:alt" content="[^"]*">`), `<meta ${property}="${kind}:image:alt" content="Cover of ${escapeHtml(featured.title)} by Ys Goldt">`);
  }
  for (const [field, value] of [["type", featured.imageType], ["width", featured.imageWidth], ["height", featured.imageHeight]]) {
    next = next.replace(new RegExp(`<meta property="og:image:${field}" content="[^"]*">`), `<meta property="og:image:${field}" content="${escapeHtml(value)}">`);
  }
  return next;
});

await update("sitemap.xml", (xml) => {
  const urls = [...new Set(catalogue.works.filter((work) => !work.canonicalUrl.includes("/serial/")).map((work) => work.canonicalUrl.split("#")[0]))];
  return replaceGeneratedBlock(xml, "sitemap", urls.map((url) => `  <url>\n    <loc>${escapeHtml(url)}</loc>\n  </url>`).join("\n"));
});

await update("press.html", (html) => {
  // Press-page presentation only; retain full catalogue synopses elsewhere.
  const works = [...catalogue.works].sort((a, b) => (b.storefrontPriority ?? 0) - (a.storefrontPriority ?? 0));
  const cards = works.map((work) => pressCard(work.id === "where-neither-of-us-ends"
    ? { ...work, description: "A science-fantasy romance about two people with erased pasts, drawn together by a devotion that may be a memory or a new beginning." }
    : work));
  return replaceGeneratedBlock(html, "press-cards", cards.join("\n"));
});

console.log(check ? "Book metadata matches books.json." : "Synced book metadata from books.json.");
