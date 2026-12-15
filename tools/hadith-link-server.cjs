const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { DatabaseSync } = require("node:sqlite");

const [nodeMajor, nodeMinor] = process.versions.node.split(".").map(Number);
if (nodeMajor < 22 || (nodeMajor === 22 && nodeMinor < 12)) {
  throw new Error("The Hadith link tool requires Node.js 22.12 or newer.");
}

const toolsDirectory = __dirname;
const databasePath = path.resolve(
  process.env.HADITH_DB_PATH ||
    path.join(toolsDirectory, "..", "..", "islamic-knowledge", "db", "hadees_content.db"),
);
const port = Number(process.env.HADITH_LINK_PORT || 4173);
const staticFiles = new Map([
  ["/naghmat-e-raza-quran-links.html", "naghmat-e-raza-quran-links.html"],
  ["/hadith-links-addon.js", "hadith-links-addon.js"],
  ["/quran-link-data.js", "quran-link-data.js"],
  ["/naghmat-e-raza-video-verse-review.html", "naghmat-e-raza-video-verse-review.html"],
  ["/naghmat-e-raza-recitation-links.html", "naghmat-e-raza-recitation-links.html"],
  ["/recitation-link-data.js", "recitation-link-data.js"],
  ["/naghmat-e-raza-video-verse-review.html", "naghmat-e-raza-video-verse-review.html"],
  ["/naghmat-e-raza-recitation-links.html", "naghmat-e-raza-recitation-links.html"],
  ["/recitation-link-data.js", "recitation-link-data.js"],
]);

if (!fs.existsSync(databasePath)) {
  throw new Error(
    `Hadith database not found at ${databasePath}. Set HADITH_DB_PATH to its location.`,
  );
}

const db = new DatabaseSync(databasePath, { readOnly: true });
const hadithBooks = db.prepare(`
  SELECT
    book_id AS bookId,
    book_name AS bookName,
    COUNT(*) AS totalHadiths
  FROM hadith
  WHERE is_enable = 1
  GROUP BY book_id, book_name
  ORDER BY CAST(book_id AS INTEGER)
`).all();
const totalHadiths = hadithBooks.reduce((total, book) => total + book.totalHadiths, 0);
const availableBookIds = new Set(hadithBooks.map((book) => String(book.bookId)));
const searchHadiths = db.prepare(`
  SELECT
    rowid AS id,
    book_id AS bookId,
    volume_id AS volumeId,
    hadith_no AS hadithNo,
    hadees_name AS title,
    without_araab AS arabic,
    translation,
    avidance AS reference,
    book_name AS bookName,
    volume_number AS volumeNumber,
    chapter_name AS chapterName,
    narrator_name AS narratorName
  FROM hadith
  WHERE hadith MATCH ? AND is_enable = 1
  ORDER BY CAST(book_id AS INTEGER), CAST(volume_number AS INTEGER),
           CAST(hadith_no AS INTEGER), rowid
  LIMIT ?
`);
const searchHadithsInBook = db.prepare(`
  SELECT
    rowid AS id,
    book_id AS bookId,
    volume_id AS volumeId,
    hadith_no AS hadithNo,
    hadees_name AS title,
    without_araab AS arabic,
    translation,
    avidance AS reference,
    book_name AS bookName,
    volume_number AS volumeNumber,
    chapter_name AS chapterName,
    narrator_name AS narratorName
  FROM hadith
  WHERE hadith MATCH ? AND is_enable = 1 AND book_id = ?
  ORDER BY CAST(volume_number AS INTEGER), CAST(hadith_no AS INTEGER), rowid
  LIMIT ?
`);
const searchHadithNumber = db.prepare(`
  SELECT
    rowid AS id,
    book_id AS bookId,
    volume_id AS volumeId,
    hadith_no AS hadithNo,
    hadees_name AS title,
    without_araab AS arabic,
    translation,
    avidance AS reference,
    book_name AS bookName,
    volume_number AS volumeNumber,
    chapter_name AS chapterName,
    narrator_name AS narratorName
  FROM hadith
  WHERE is_enable = 1 AND CAST(hadith_no AS TEXT) = ?
    AND (? IS NULL OR book_id = ?)
  ORDER BY CAST(book_id AS INTEGER), CAST(volume_number AS INTEGER),
           CAST(hadith_no AS INTEGER), rowid
  LIMIT ?
`);

function sendJson(response, status, value) {
  response.writeHead(status, {
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(JSON.stringify(value));
}

function buildMatchQuery(value) {
  return value
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 10)
    .map((term) => `"${term.replace(/"/g, '""')}"`)
    .join(" AND ");
}

const server = http.createServer((request, response) => {
  const url = new URL(request.url, "http://127.0.0.1");
  if (request.method !== "GET") {
    sendJson(response, 405, { error: "Only GET requests are supported." });
    return;
  }

  if (url.pathname === "/") {
    response.writeHead(302, { Location: "/naghmat-e-raza-quran-links.html" });
    response.end();
    return;
  }

  if (url.pathname === "/api/hadith/search") {
    const query = url.searchParams.get("q")?.trim() ?? "";
    const isHadithNumber = /^\d+$/.test(query);
    const bookId = url.searchParams.get("bookId")?.trim() ?? "";
    if (bookId && !availableBookIds.has(bookId)) {
      sendJson(response, 400, { error: "The selected Hadith book is not available." });
      return;
    }
    const selectedBook = hadithBooks.find((book) => String(book.bookId) === bookId);
    const resultCount = selectedBook ? selectedBook.totalHadiths : totalHadiths;
    if (query.length < 2 && !isHadithNumber) {
      sendJson(response, 200, { results: [], totalHadiths: resultCount });
      return;
    }
    if (query.length > 200) {
      sendJson(response, 400, { error: "Search text must be 200 characters or fewer." });
      return;
    }

    const requestedLimit = Number(url.searchParams.get("limit"));
    const limit = Number.isFinite(requestedLimit)
      ? Math.min(60, Math.max(1, Math.floor(requestedLimit)))
      : 30;
    try {
      const results = isHadithNumber
        ? searchHadithNumber.all(query, selectedBook?.bookId ?? null, selectedBook?.bookId ?? null, limit)
        : selectedBook
          ? searchHadithsInBook.all(buildMatchQuery(query), selectedBook.bookId, limit)
          : searchHadiths.all(buildMatchQuery(query), limit);
      sendJson(response, 200, { results, totalHadiths: resultCount });
    } catch (error) {
      console.error("Hadith full-text search failed", error);
      sendJson(response, 400, { error: "Search syntax was not accepted. Try simpler words." });
    }
    return;
  }

  if (url.pathname === "/api/hadith/books") {
    sendJson(response, 200, { books: hadithBooks });
    return;
  }

  const fileName = staticFiles.get(url.pathname);
  if (!fileName) {
    sendJson(response, 404, { error: "Not found." });
    return;
  }

  const filePath = path.join(toolsDirectory, fileName);
  const contentType = fileName.endsWith(".html")
    ? "text/html; charset=utf-8"
    : "application/javascript; charset=utf-8";
  response.writeHead(200, {
    "Cache-Control": "no-cache",
    "Content-Type": contentType,
    "X-Content-Type-Options": "nosniff",
  });
  fs.createReadStream(filePath).pipe(response);
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Hadith verse-link tool: http://127.0.0.1:${port}/`);
  console.log(`Read-only Hadith source: ${databasePath} (${totalHadiths} enabled records)`);
});

function closeServer() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on("SIGINT", closeServer);
process.on("SIGTERM", closeServer);
