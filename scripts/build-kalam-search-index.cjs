const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const { createHash } = require("node:crypto");
const ts = require("typescript");
const { DatabaseSync } = require("node:sqlite");

const [nodeMajor, nodeMinor] = process.versions.node.split(".").map(Number);
if (nodeMajor < 22 || (nodeMajor === 22 && nodeMinor < 5)) {
  throw new Error("Building the Kalam search database requires Node.js 22.5 or newer.");
}

const root = path.resolve(__dirname, "..");
const outputPath = path.join(root, "assets", "kalam-search-v1.db");
const temporaryPath = `${outputPath}.tmp`;
const schemaVersion = 1;
const compilerOptions = {
  esModuleInterop: true,
  module: ts.ModuleKind.CommonJS,
  target: ts.ScriptTarget.ES2020,
};

const originalResolveFilename = Module._resolveFilename;
Module._resolveFilename = function resolveFilename(request, parent, isMain, options) {
  const resolvedRequest = request.startsWith("@/")
    ? path.join(root, request.slice(2))
    : request;
  return originalResolveFilename.call(this, resolvedRequest, parent, isMain, options);
};

require.extensions[".ts"] = (module, filename) => {
  const source = fs.readFileSync(filename, "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions,
    fileName: filename,
  }).outputText;
  module._compile(output, filename);
};

const { kalams } = require(path.join(root, "src", "data", "index.ts"));
const { buildSearchDocuments } = require(path.join(root, "src", "search", "buildDocuments.ts"));
const { normalizeText, phoneticNormalizeText } = require(path.join(root, "src", "search", "normalize.ts"));

function addPostings(text, wordSet, trigramSet) {
  const forms = new Set([normalizeText(text), phoneticNormalizeText(text)]);
  for (const form of forms) {
    for (const token of form.split(" ").filter(Boolean)) {
      wordSet.add(token);
      const characters = Array.from(token);
      for (let offset = 0; offset <= characters.length - 3; offset += 1) {
        trigramSet.add(characters.slice(offset, offset + 3).join(""));
      }
    }
  }
}

async function build() {
  const docs = await buildSearchDocuments(kalams);
  const fingerprint = createHash("sha256")
    .update(String(schemaVersion))
    .update(normalizeText.toString())
    .update(phoneticNormalizeText.toString())
    .update(addPostings.toString())
    .update(JSON.stringify(docs))
    .digest("hex")
    .slice(0, 12);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  if (fs.existsSync(temporaryPath)) fs.unlinkSync(temporaryPath);

  const db = new DatabaseSync(temporaryPath);
  try {
    db.exec(`
      PRAGMA journal_mode = OFF;
      PRAGMA synchronous = OFF;
      PRAGMA page_size = 4096;
      PRAGMA user_version = ${schemaVersion};
      CREATE TABLE search_doc (
        id INTEGER PRIMARY KEY,
        kind TEXT NOT NULL,
        kalam_id TEXT NOT NULL,
        verse_index INTEGER NOT NULL,
        lang TEXT NOT NULL,
        line TEXT NOT NULL,
        companion TEXT,
        norm TEXT NOT NULL
      );
      CREATE TABLE search_alias (
        doc_id INTEGER NOT NULL,
        alias_index INTEGER NOT NULL,
        text TEXT NOT NULL,
        kind TEXT NOT NULL,
        PRIMARY KEY (doc_id, alias_index)
      ) WITHOUT ROWID;
      CREATE TABLE search_visibility (
        display_lang TEXT NOT NULL,
        doc_id INTEGER NOT NULL,
        PRIMARY KEY (display_lang, doc_id)
      ) WITHOUT ROWID;
      CREATE TABLE search_word (
        token TEXT NOT NULL,
        doc_id INTEGER NOT NULL,
        PRIMARY KEY (token, doc_id)
      ) WITHOUT ROWID;
      CREATE TABLE search_trigram (
        gram TEXT NOT NULL,
        doc_id INTEGER NOT NULL,
        PRIMARY KEY (gram, doc_id)
      ) WITHOUT ROWID;
      CREATE INDEX search_doc_kalam_idx ON search_doc (kalam_id, kind);
    `);

    const insertDoc = db.prepare(`
      INSERT INTO search_doc (id, kind, kalam_id, verse_index, lang, line, companion, norm)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertAlias = db.prepare(
      "INSERT INTO search_alias (doc_id, alias_index, text, kind) VALUES (?, ?, ?, ?)",
    );
    const insertVisibility = db.prepare(
      "INSERT INTO search_visibility (display_lang, doc_id) VALUES (?, ?)",
    );
    const insertWord = db.prepare(
      "INSERT OR IGNORE INTO search_word (token, doc_id) VALUES (?, ?)",
    );
    const insertTrigram = db.prepare(
      "INSERT OR IGNORE INTO search_trigram (gram, doc_id) VALUES (?, ?)",
    );

    db.exec("BEGIN");
    try {
      for (const doc of docs) {
        insertDoc.run(
          doc.id,
          doc.kind,
          doc.kalamId,
          doc.verseIndex,
          doc.lang,
          doc.line,
          doc.companion ?? null,
          doc.norm,
        );
        for (const displayLang of doc.visibleIn) {
          insertVisibility.run(displayLang, doc.id);
        }

        const words = new Set();
        const trigrams = new Set();
        addPostings(doc.norm, words, trigrams);
        for (const [aliasIndex, alias] of (doc.aliases ?? []).entries()) {
          insertAlias.run(doc.id, aliasIndex, alias.text, alias.kind);
          addPostings(alias.text, words, trigrams);
        }
        for (const token of words) insertWord.run(token, doc.id);
        for (const gram of trigrams) insertTrigram.run(gram, doc.id);
      }
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }

    db.exec("PRAGMA optimize");
    const integrity = db.prepare("PRAGMA integrity_check").get().integrity_check;
    if (integrity !== "ok") {
      throw new Error(`Generated database integrity check failed: ${integrity}`);
    }
    const counts = {
      docs: db.prepare("SELECT COUNT(*) AS count FROM search_doc").get().count,
      words: db.prepare("SELECT COUNT(*) AS count FROM search_word").get().count,
      trigrams: db.prepare("SELECT COUNT(*) AS count FROM search_trigram").get().count,
    };
    db.close();
    if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
    fs.renameSync(temporaryPath, outputPath);
    fs.writeFileSync(
      path.join(root, "src", "search", "databaseVersion.ts"),
      `export const KALAM_SEARCH_SCHEMA_VERSION = ${schemaVersion};\n` +
        `export const KALAM_SEARCH_DB_NAME = "kalam-search-${schemaVersion}-${fingerprint}.db";\n`,
    );
    console.log(`Built ${path.relative(root, outputPath)}: ${JSON.stringify(counts)}`);
  } catch (error) {
    db.close();
    if (fs.existsSync(temporaryPath)) fs.unlinkSync(temporaryPath);
    throw error;
  }
}

build().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
