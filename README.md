# Welcome to your Expo app 👋

This is an [Expo](https://expo.dev) project created with [`create-expo-app`](https://www.npmjs.com/package/create-expo-app).

## Get started

1. Install dependencies

   ```bash
   npm install
   ```

2. Start the app

   ```bash
   npx expo start
   ```

In the output, you'll find options to open the app in a

- [development build](https://docs.expo.dev/develop/development-builds/introduction/)
- [Android emulator](https://docs.expo.dev/workflow/android-studio-emulator/)
- [iOS simulator](https://docs.expo.dev/workflow/ios-simulator/)
- [Expo Go](https://expo.dev/go), a limited sandbox for trying out app development with Expo

You can start developing by editing the files inside the **app** directory. This project uses [file-based routing](https://docs.expo.dev/router/introduction).

## Kalam search index

Home search uses a generated, read-only SQLite index separate from the Sharah database. After changing Kalam text or search normalization, run `npm run build:search-index` with Node.js 22.5 or newer and include the updated `assets/kalam-search-v1.db` and `src/search/databaseVersion.ts`.

## Quran and Hadith verse links

Run `npm run tools:hadith-links` with Node.js 22.12 or newer to open the local verse-link tool at `http://127.0.0.1:4173/`. It reads the sibling `islamic-knowledge/db/hadees_content.db` in read-only mode; set `HADITH_DB_PATH` if the database is elsewhere. The Hadith picker can filter searches by any enabled book, and numeric searches match exact Hadith numbers (including single-digit numbers). Per-verse notes and Hadith links are saved in browser storage; Hadith links are exported separately from Quran links.

To bundle fresh exports into the app, run `python scripts/sync_verse_references.py` (defaults to `~/Downloads/naghmat-e-raza-quran-links.json` and `~/Downloads/naghmat-e-raza-hadith-links.json`; override with `--quran`, `--hadith`, and `--hadith-db`). This regenerates `src/data/verseReferences.ts`, enriching Hadith Arabic with the vocalized `with_araab` text from `islamic-knowledge/db/hadees_content.db` (the link tool exports `without_araab`) and formatting the `؎` footnote markers as superscripts (`¹`, `²`, ...). Verses with links show a single references icon that opens one bottom sheet with Quran and Hadith tabs (only the available tab is shown when a verse has links of one kind).

## Sharah Hindi translation editor

Run `npm run tools:sharah-hindi` with Node.js 22.12 or newer, then open `http://127.0.0.1:4174/`. The editor reads the Roman Urdu Sharahe Kalaame Raza from the bundled SQLite database in read-only mode. Hindi drafts are saved in browser storage and can be imported or exported as a separate JSON file; the source database is never modified by the editor.

To import an exported Hindi translation JSON into the bundled Sharah database as the Hindi edition, run `python scripts/sync_sharah_hindi.py` (optionally with `--source <json>` or `--dry-run`). The Hindi edition contains only Devanagari Hindi content, with no Roman Urdu verse context.

## Get a fresh project

When you're ready, run:

```bash
npm run reset-project
```

This command will move the starter code to the **app-example** directory and create a blank **app** directory where you can start developing.

## Learn more

To learn more about developing your project with Expo, look at the following resources:

- [Expo documentation](https://docs.expo.dev/): Learn fundamentals, or go into advanced topics with our [guides](https://docs.expo.dev/guides).
- [Learn Expo tutorial](https://docs.expo.dev/tutorial/introduction/): Follow a step-by-step tutorial where you'll create a project that runs on Android, iOS, and the web.

## Join the community

Join our community of developers creating universal apps.

- [Expo on GitHub](https://github.com/expo/expo): View our open source platform and contribute.
- [Discord community](https://chat.expo.dev): Chat with Expo users and ask questions.
