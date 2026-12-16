const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const [nodeMajor, nodeMinor] = process.versions.node.split(".").map(Number);
if (nodeMajor < 22 || (nodeMajor === 22 && nodeMinor < 12)) {
  throw new Error("The Sharah Hindi translation tool requires Node.js 22.12 or newer.");
}

const port = Number(process.env.SHARAH_TRANSLATION_PORT || 4174);
const databasePath = path.resolve(
  __dirname,
  "..",
  "assets",
  "sharahe-kalaame-raza-roman-urdu.db",
);
const htmlPath = path.join(__dirname, "sharah-hindi-translation.html");

if (!fs.existsSync(databasePath)) {
  throw new Error(`Sharah database not found at ${databasePath}.`);
}

const db = new DatabaseSync(databasePath, { readOnly: true });

function sendJson(response, status, value) {
  response.writeHead(status, {
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(JSON.stringify(value));
}

function getSource() {
  const book = db.prepare(`
    SELECT slug, title, author, language, source_file AS sourceFile
    FROM book
    WHERE slug = 'sharahe-kalaame-raza-roman-urdu'
  `).get();
  if (!book) throw new Error("Roman Urdu Sharahe Kalaame Raza was not found.");

  const rows = db.prepare(`
    SELECT
      s.section_no AS sectionNo,
      s.title AS sectionTitle,
      s.start_printed_page AS startPrintedPage,
      s.end_printed_page AS endPrintedPage,
      b.id AS blockId,
      b.sequence_no AS sequenceNo,
      b.block_type AS blockType,
      b.pdf_page AS pdfPage,
      b.printed_page AS printedPage,
      b.text
    FROM section s
    JOIN book bk ON bk.id = s.book_id
    JOIN block b ON b.section_id = s.id
    WHERE bk.slug = 'sharahe-kalaame-raza-roman-urdu'
    ORDER BY s.section_no, b.sequence_no
  `).all();

  const sections = [];
  let currentSection = null;
  for (const row of rows) {
    if (!currentSection || currentSection.sectionNo !== row.sectionNo) {
      currentSection = {
        sectionNo: row.sectionNo,
        title: row.sectionTitle,
        startPrintedPage: row.startPrintedPage,
        endPrintedPage: row.endPrintedPage,
        blocks: [],
      };
      sections.push(currentSection);
    }
    currentSection.blocks.push({
      blockId: row.blockId,
      sequenceNo: row.sequenceNo,
      blockType: row.blockType,
      pdfPage: row.pdfPage,
      printedPage: row.printedPage,
      text: row.text,
    });
  }

  return { book, sections };
}

const server = http.createServer((request, response) => {
  const url = new URL(request.url, "http://127.0.0.1");
  if (request.method !== "GET") {
    sendJson(response, 405, { error: "Only GET requests are supported." });
    return;
  }

  if (url.pathname === "/" || url.pathname === "/sharah-hindi-translation.html") {
    response.writeHead(200, {
      "Cache-Control": "no-store",
      "Content-Type": "text/html; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    });
    response.end(fs.readFileSync(htmlPath));
    return;
  }

  if (url.pathname === "/api/sharah/sections") {
    try {
      sendJson(response, 200, getSource());
    } catch (error) {
      console.error("Could not read Roman Urdu Sharah source", error);
      sendJson(response, 500, { error: "Could not read the Roman Urdu Sharah source." });
    }
    return;
  }

  sendJson(response, 404, { error: "Not found." });
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Sharah Hindi translation editor running at http://127.0.0.1:${port}/`);
});

server.on("close", () => db.close());
