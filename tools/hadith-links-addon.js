(() => {
  const HADITH_STORE = "naghmat-kalam-hadith-links-v1";
  let hadithLinks = {};
  let hadithHits = [];
  let hadithVerseNo = 0;
  let hadithSearchTimer = null;
  let hadithSearchRevision = 0;
  let hadithBooks = [];

  try {
    hadithLinks = JSON.parse(localStorage.getItem(HADITH_STORE) || "{}");
  } catch (error) {
    console.warn("Could not load saved Hadith links", error);
  }

  const quranPanel = document.querySelector("#quran-panel");
  const hadithPanel = document.createElement("section");
  hadithPanel.id = "hadith-panel";
  hadithPanel.className = "quran-panel";
  hadithPanel.innerHTML = `
    <h2>Choose Hadith for <span id="target-hadith-verse"></span></h2>
    <div class="picker-actions">
      <button type="button" class="secondary" data-scroll-hadith-verse>Scroll to verse</button>
      <button type="button" class="secondary" data-link-quran-from-hadith>Link Quran ayat to this verse</button>
    </div>
    <p>Searches the local read-only Hadith database by Arabic or Urdu text, book, chapter, or number.</p>
    <select id="hadith-book" aria-label="Filter Hadith by book">
      <option value="">All books</option>
    </select>
    <input id="hadith-search" type="search" placeholder="Search Hadith text or reference">
    <div id="hadith-status" class="small" role="status">Enter a Hadith number or at least two characters to search.</div>
    <div id="hadith-results" class="quran-results"></div>
  `;
  quranPanel.after(hadithPanel);

  quranPanel.addEventListener("click", (event) => {
    if (event.target.closest("[data-link-hadith-from-quran]")) {
      openHadithPicker(targetVerse);
    }
  });
  hadithPanel.addEventListener("click", (event) => {
    if (event.target.closest("[data-scroll-hadith-verse]")) {
      scrollToVerse(hadithVerseNo);
    } else if (event.target.closest("[data-link-quran-from-hadith]")) {
      openPicker(hadithVerseNo);
    }
  });

  const style = document.createElement("style");
  style.textContent = `
    .hadith-linked-ref{border-color:#b7d2bd}
    .hadith-linked-ref .hadith-summary{font-size:12px;color:#24563a}
     .hadith-arabic{direction:rtl;text-align:right;font:21px/1.9 serif;margin-top:8px}
     .hadith-translation{text-align:right;white-space:pre-wrap;color:#394a40;margin:6px 0}
     .hadith-roman{white-space:pre-wrap;color:#526158;margin:6px 0}
     .hadith-actions{display:flex;justify-content:flex-end;margin-top:8px}
  `;
  document.head.appendChild(style);

  const exportButton = document.createElement("button");
  exportButton.id = "export-hadith";
  exportButton.className = "secondary";
  exportButton.textContent = "Export Hadith links";
  document.querySelector(".toolbar").appendChild(exportButton);

  function hadithRefHtml(kalamId, verseNo) {
    return (hadithLinks[refKey(kalamId, verseNo)] || [])
      .map((hadith, index) => {
        const detail = [
          hadith.bookName,
          hadith.volumeNumber ? `Vol. ${hadith.volumeNumber}` : "",
          hadith.hadithNo ? `Hadith ${hadith.hadithNo}` : "",
          hadith.chapterName,
        ].filter(Boolean).join(" · ");
        return `<div class="ref hadith-linked-ref">
          <div class="hadith-summary">${esc(detail || `Hadith record ${hadith.id}`)}</div>
          <div class="hadith-actions"><button class="secondary" data-remove-hadith="${index}" data-verse="${verseNo}">Remove Hadith link</button></div>
        </div>`;
      })
      .join("");
  }

  function renderHadithLinks() {
    if (!selected) return;
    document.querySelectorAll("#selected-kalam .verse").forEach((verse) => {
      const numberText = verse.querySelector(".verse-number")?.textContent || "";
      const verseNo = Number(numberText.match(/\d+/)?.[0]);
      if (!Number.isInteger(verseNo) || verseNo < 1) return;

      const actions = verse.querySelector(".verse-actions");
      if (actions && !actions.querySelector("[data-link-hadith]")) {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.linkHadith = String(verseNo);
        button.textContent = "Link Hadith";
        button.onclick = () => openHadithPicker(verseNo);
        actions.appendChild(button);
      }

      const refs = verse.querySelector(".refs");
      if (refs) refs.insertAdjacentHTML("beforeend", hadithRefHtml(selected.id, verseNo));
    });

    document.querySelectorAll("[data-remove-hadith]").forEach((button) => {
      button.onclick = () => {
        const verseNo = Number(button.dataset.verse);
        const key = refKey(selected.id, verseNo);
        const rows = hadithLinks[key] || [];
        rows.splice(Number(button.dataset.removeHadith), 1);
        if (rows.length === 0) delete hadithLinks[key];
        persistHadithLinks();
        renderKalam();
      };
    });
  }

  function persistHadithLinks() {
    try {
      localStorage.setItem(HADITH_STORE, JSON.stringify(hadithLinks));
      return true;
    } catch (error) {
      console.error("Could not save Hadith links", error);
      alert("Browser storage is unavailable. Export the Hadith links before closing this page.");
      return false;
    }
  }

  function openHadithPicker(verseNo) {
    hadithVerseNo = verseNo;
    quranPanel.classList.remove("active");
    hadithPanel.classList.add("active");
    document.querySelector("#target-hadith-verse").textContent =
      `${selected.urTitle || selected.title} · verse ${verseNo}`;
    document.querySelector("#hadith-search").value = "";
    updateHadithSearchHint();
    document.querySelector("#hadith-results").innerHTML =
      '<div class="empty">Enter a Hadith number or at least two characters to search.</div>';
    hadithPanel.scrollIntoView({ behavior: "smooth" });
    document.querySelector("#hadith-search").focus();
  }

  function renderHadithResults(results) {
    hadithHits = results;
    document.querySelector("#hadith-results").innerHTML = results.map((hadith, index) => {
      const metadata = [
        hadith.bookName,
        hadith.volumeNumber ? `Vol. ${hadith.volumeNumber}` : "",
        hadith.hadithNo ? `Hadith ${hadith.hadithNo}` : "",
        hadith.chapterName,
      ].filter(Boolean).join(" · ");
      const arabic = hadith.arabic || hadith.arabicUnvowelled || "";
      return `<article class="qresult">
        <div class="qref">${esc(metadata || `Hadith record ${hadith.id}`)}</div>
        ${hadith.narratorName ? `<div class="small">${esc(hadith.narratorName)}</div>` : ""}
         ${arabic ? `<div class="hadith-arabic">${esc(arabic)}</div>` : ""}
         ${hadith.translation ? `<div class="hadith-translation" dir="auto">${esc(hadith.translation)}</div>` : ""}
         ${hadith.romanUrdu ? `<div class="hadith-roman" dir="auto">${esc(hadith.romanUrdu)}</div>` : ""}
         ${hadith.reference ? `<div class="small">${esc(hadith.reference)}</div>` : ""}
        <button type="button" data-select-hadith="${index}">Link this Hadith</button>
      </article>`;
    }).join("") || '<div class="empty">No matching Hadith records.</div>';

    document.querySelectorAll("[data-select-hadith]").forEach((button) => {
      button.onclick = () => {
        if (!selected || hadithVerseNo < 1) return;
        const hadith = hadithHits[Number(button.dataset.selectHadith)];
        if (!hadith) return;
        const key = refKey(selected.id, hadithVerseNo);
        const refs = hadithLinks[key] || (hadithLinks[key] = []);
        if (!refs.some((row) => row.id === hadith.id)) refs.push(hadith);
        if (!persistHadithLinks()) return;
        renderKalam();
        document.querySelector("#hadith-results").innerHTML =
          `<div class="empty">Linked ${esc(hadith.bookName || "Hadith")} · ${esc(hadith.hadithNo || hadith.id)} to verse ${hadithVerseNo}.</div>
          <div class="picker-actions">
            <button type="button" class="secondary" data-link-quran-from-hadith>Link Quran ayat to verse ${hadithVerseNo}</button>
            <button type="button" class="secondary" data-scroll-hadith-verse>Scroll to verse</button>
          </div>`;
      };
    });
  }

  async function searchHadiths(query, revision) {
    try {
      const params = new URLSearchParams({ q: query, limit: "40" });
      const bookId = document.querySelector("#hadith-book").value;
      if (bookId) params.set("bookId", bookId);
      const response = await fetch(`/api/hadith/search?${params}`);
      const result = await response.json();
      if (revision !== hadithSearchRevision) return;
      if (!response.ok) throw new Error(result.error || `Search failed (${response.status}).`);
      const selectedBook = hadithBooks.find((book) => String(book.bookId) === bookId);
      document.querySelector("#hadith-status").textContent =
        `${result.results.length} matches · ${result.totalHadiths.toLocaleString()} records${selectedBook ? ` in ${bookDisplayName(selectedBook)}` : " across all books"}`;
      renderHadithResults(result.results);
    } catch (error) {
      if (revision !== hadithSearchRevision) return;
      console.error("Hadith search request failed", error);
      document.querySelector("#hadith-status").textContent =
        error instanceof Error ? error.message : "Hadith search failed.";
      document.querySelector("#hadith-results").innerHTML =
        '<div class="empty">Could not reach the local Hadith database. Start the verse-link tool with npm run tools:hadith-links.</div>';
    }
  }

  function bookDisplayName(book) {
    const romanizedNames = {
      1: "Mirat al-Manajih (Mishkat al-Masabih)",
      12: "Faizan Riyad al-Salihin",
    };
    const romanizedName = romanizedNames[book.bookId];
    return romanizedName ? `${romanizedName} — ${book.bookName.trim()}` : book.bookName.trim();
  }

  function updateHadithSearchHint() {
    const selectedBookId = document.querySelector("#hadith-book").value;
    const selectedBook = hadithBooks.find((book) => String(book.bookId) === selectedBookId);
    document.querySelector("#hadith-status").textContent = selectedBook
      ? `Search within ${bookDisplayName(selectedBook)} (${selectedBook.totalHadiths.toLocaleString()} records). Enter a Hadith number or at least two search characters.`
      : "Search all books by Arabic or Urdu text, book, chapter, or number. Enter a Hadith number or at least two search characters.";
  }

  async function loadHadithBooks() {
    try {
      const response = await fetch("/api/hadith/books");
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || `Book list failed (${response.status}).`);
      hadithBooks = result.books;
      const bookSelect = document.querySelector("#hadith-book");
      for (const book of hadithBooks) {
        const option = document.createElement("option");
        option.value = String(book.bookId);
        option.textContent = `${bookDisplayName(book)} (${book.totalHadiths.toLocaleString()})`;
        bookSelect.appendChild(option);
      }
      updateHadithSearchHint();
    } catch (error) {
      console.error("Could not load Hadith books", error);
      document.querySelector("#hadith-status").textContent =
        error instanceof Error ? `Could not load the Hadith book list: ${error.message}` : "Could not load the Hadith book list.";
    }
  }

  function runHadithSearch() {
    clearTimeout(hadithSearchTimer);
    const revision = ++hadithSearchRevision;
    const query = document.querySelector("#hadith-search").value.trim();
    if (query.length < 2 && !/^\d+$/.test(query)) {
      updateHadithSearchHint();
      document.querySelector("#hadith-results").innerHTML =
        '<div class="empty">Enter a Hadith number or at least two characters to search.</div>';
      return;
    }
    document.querySelector("#hadith-status").textContent = "Searching…";
    hadithSearchTimer = setTimeout(() => searchHadiths(query, revision), 250);
  }

  document.querySelector("#hadith-search").addEventListener("input", runHadithSearch);
  document.querySelector("#hadith-book").addEventListener("change", runHadithSearch);
  loadHadithBooks();

  const originalOpenPicker = openPicker;
  openPicker = (verseNo) => {
    hadithPanel.classList.remove("active");
    originalOpenPicker(verseNo);
  };

  const originalSelectKalam = selectKalam;
  selectKalam = (kalam) => {
    hadithPanel.classList.remove("active");
    originalSelectKalam(kalam);
  };

  const originalRenderKalam = renderKalam;
  renderKalam = (...args) => {
    originalRenderKalam(...args);
    renderHadithLinks();
  };

  exportButton.onclick = () => {
    const output = Object.entries(hadithLinks).flatMap(([key, refs]) => {
      const split = key.lastIndexOf(":");
      const kalamId = key.slice(0, split);
      const verseNo = Number(key.slice(split + 1));
      const kalam = K.find((item) => item.id === kalamId);
      return refs.map((hadith) => ({
        kalamId,
        kalamTitle: kalam?.urTitle || kalam?.title || "",
        kalamVerseNo: verseNo,
        hadithId: hadith.id,
        ...hadith,
        sourceDatabase: hadith.sourceDatabase || "hadees_content.db",
      }));
    });
    const anchor = document.createElement("a");
    anchor.href = URL.createObjectURL(
      new Blob([JSON.stringify(output, null, 2)], { type: "application/json" }),
    );
    anchor.download = "naghmat-e-raza-hadith-links.json";
    anchor.click();
    URL.revokeObjectURL(anchor.href);
  };
})();
