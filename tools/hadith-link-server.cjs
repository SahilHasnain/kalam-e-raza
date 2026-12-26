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
const sahihBukhariDatabasePath = path.resolve(
  process.env.SAHIH_BUKHARI_DB_PATH ||
    path.join(toolsDirectory, "..", "..", "islamic-knowledge", "db", "sahih_bukhari_enve.db"),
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
if (!fs.existsSync(sahihBukhariDatabasePath)) {
  throw new Error(
    `Sahih Bukhari database not found at ${sahihBukhariDatabasePath}. Set SAHIH_BUKHARI_DB_PATH to its location.`,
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
const SAHIH_BUKHARI_BOOK_ID = "sahih-bukhari-enve";
const sahihBukhariDb = new DatabaseSync(sahihBukhariDatabasePath, { readOnly: true });
const sahihBukhariRows = sahihBukhariDb.prepare(`
  SELECT
    id,
    hadith_no AS hadithNo,
    hex(urdu) AS urduHex,
    hex(roman_urdu) AS romanUrduHex
  FROM hadith
  ORDER BY hadith_no
`).all().map((row) => ({
  ...row,
  id: `sahih-bukhari-enve:${row.id}`,
  bookId: SAHIH_BUKHARI_BOOK_ID,
  hadithNo: String(row.hadithNo),
  title: "",
  arabic: "",
  translation: Buffer.from(row.urduHex, "hex").toString("utf8"),
  romanUrdu: row.romanUrduHex ? Buffer.from(row.romanUrduHex, "hex").toString("utf8") : "",
  reference: `Sahih Bukhari Hadith ${row.hadithNo}`,
  bookName: "Sahih Bukhari Urdu & Roman",
  volumeNumber: "",
  chapterName: "",
  narratorName: "",
  sourceDatabase: "sahih_bukhari_enve.db",
}));
const sahihBukhariBook = {
  bookId: SAHIH_BUKHARI_BOOK_ID,
  bookName: "Sahih Bukhari Urdu & Roman",
  totalHadiths: sahihBukhariRows.length,
};
const allHadithBooks = [...hadithBooks, sahihBukhariBook];
const totalHadiths = allHadithBooks.reduce((total, book) => total + book.totalHadiths, 0);
const availableBookIds = new Set(allHadithBooks.map((book) => String(book.bookId)));
const sahihBukhariSearchRows = sahihBukhariRows.map((row) => ({
  ...row,
  searchText: `${row.hadithNo} ${row.translation} ${row.romanUrdu}`.toLocaleLowerCase(),
}));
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
    const selectedBook = allHadithBooks.find((book) => String(book.bookId) === bookId);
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
      let results;
      if (selectedBook?.bookId === SAHIH_BUKHARI_BOOK_ID) {
        results = sahihBukhariSearchRows
          .filter((row) => isHadithNumber
            ? row.hadithNo === query
            : query.toLocaleLowerCase().split(/\s+/).every((term) => row.searchText.includes(term)))
          .slice(0, limit);
      } else {
        const primaryResults = isHadithNumber
          ? searchHadithNumber.all(query, selectedBook?.bookId ?? null, selectedBook?.bookId ?? null, limit)
          : selectedBook
            ? searchHadithsInBook.all(buildMatchQuery(query), selectedBook.bookId, limit)
            : searchHadiths.all(buildMatchQuery(query), limit);
        const sahihBukhariResults = (!selectedBook || selectedBook.bookId === SAHIH_BUKHARI_BOOK_ID)
          ? sahihBukhariSearchRows
            .filter((row) => isHadithNumber
              ? row.hadithNo === query
              : query.toLocaleLowerCase().split(/\s+/).every((term) => row.searchText.includes(term)))
            .slice(0, limit)
          : [];
        results = [
          ...primaryResults.map((row) => ({ ...row, sourceDatabase: "hadees_content.db" })),
          ...sahihBukhariResults,
        ].slice(0, limit);
      }
      sendJson(response, 200, { results, totalHadiths: resultCount });
    } catch (error) {
      console.error("Hadith full-text search failed", error);
      sendJson(response, 400, { error: "Search syntax was not accepted. Try simpler words." });
    }
    return;
  }

  if (url.pathname === "/api/hadith/books") {
    sendJson(response, 200, { books: allHadithBooks });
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
    sahihBukhariDb.close();
    process.exit(0);
  });
}

process.on("SIGINT", closeServer);
process.on("SIGTERM", closeServer);
