# UC Format Auto-fill — Design

**Status:** Proposal, not started
**Module:** UC Request (Utilization Certificate)
**Related:** UC Ledger (`src/components/UCLedger.tsx`, `src/services/ucLedger.ts`), UC Request workflow (`patchs/create_uc_request_workflow.py`)

---

## 1. Problem

Every funding agency asks for its Utilization Certificate in its own format, and many agencies have several (per scheme, per UC type). There are already tens of formats and there could be **100–200**. They also change from time to time, and they come in every file type: Word, Excel, **PDF** and old **.doc**. ANRF, for example, publishes separate UC templates for recurring and non-recurring budgets and for seminars, plus Statement of Expenditure templates for each scheme. Most of these are PDFs, and two are old .doc files. Some formats are not published at all: they are typed up by the PI or the institute in Word. Today the PI uploads the agency's format, and R&D Staff copies figures by hand from the accounts into that format. This is slow, and figures can be copied wrongly.

Nearly all the figures in these formats already exist in the **UC Ledger**: fund received, committed, paid, balances, head-wise amounts and financial-year figures. A few figures need a calculation, for example `opening balance + received − spent = closing balance`.

## 2. Goal

1. The PI uploads the agency's format(s) with the UC Request, as they do today. Often there is more than one: a UC plus a Statement of Expenditure, or separate recurring and non-recurring UCs.
2. The system reads the format, works out which blanks need which figures, and fills them from the UC Ledger. It applies a formula where one is needed.
3. Staff sees the filled format in the editor, side by side with the UC Ledger, checks every value, corrects any that are wrong, and sends the filled copy to the PI.
4. The PI downloads the filled copy: a **PDF to print and sign**, plus the **filled .docx / .xlsx**, which is the agency's own file with the values filled in. The PI signs the printout, sends the physical copy, and forwards the request online.

**Not a goal:** replacing the offline signatures (Registrar / CA / HoS / Dean). The rest of the workflow is unchanged.

## 3. How it fits into the current workflow

No new workflow states are needed. The feature plugs into the states that already exist:

| Stage (existing state) | Who | What happens with the format |
|---|---|---|
| Draft → **Submit** | PI | Uploads the agency format(s) as "UC Format" attachment rows, if they have them. This is optional when the format is already in the format library (§8.1). The PI also picks the **period** the UC is for: a financial year, since inception, or a custom from–to date range. |
| **Pending Staff Review** | Staff | Opens **Prepare UC** and, for each document, chooses the format: the PI's upload, a format from the **library**, or a new upload (§8.7). A format already mapped in the library loads and fills at once. Word opens in the editor, Excel as a sheet (§9), PDF as its own pages (§10). Staff verifies it against the ledger, side by side, and saves. **Forward to PI for Verification** is blocked until the filled UC is marked verified. |
| **Pending PI Verification** | PI | **Reviews only: the PI cannot edit the filled UC.** Downloads the PDF (to print and sign) and the filled .docx / .xlsx (see §13). If everything is right, the PI signs the printout, sends the **physical copy only** (no scan is uploaded), and forwards online (**Verify & Print**, as today). If a figure or detail is wrong, the PI uses **Put Back** with a comment saying what to correct (§11.1). |
| **Pending Staff Review** (after a Put Back) | Staff | Corrects the documents, re-checks the changed values, marks them verified again, and forwards to the PI again (§11.1). |
| **Pending Staff Approval** | Staff | The frozen filled copy is shown. Forwards to HoS as today. |
| HoS → … | as today | The frozen filled copy is shown and printed with the request. |

**One request, several documents.** A UC Request can carry several format documents, for example *UC – Recurring*, *UC – Non-Recurring* and *Statement of Expenditure*. Each one is filled and verified on its own, with its own template, checklist and output files. Forward to PI is blocked until **every** document is verified. Printing produces one combined PDF of all the documents, in order (§12).

## 4. The two problems to solve

**A. Understanding a format:** which blank in the document needs which figure.
**B. Filling and checking it:** getting the figure from the ledger, calculating it, letting Staff verify it, and producing the output.

B is straightforward. A is the hard part, because the formats keep changing. The design therefore does not try to "understand" an unknown document fully on its own. It uses:

1. **A format library in MinIO.** Every format file is stored once in a shared library (§8.1). It is marked up **once**: someone in Staff marks which blank is which figure. From then on, Staff picks it from the library, or the system recognises it in a PI's upload, and it fills automatically.
2. **Suggestions for new formats.** When an uploaded format does not match any template, the system proposes fields by matching the labels it reads ("Grant received during the year", "Unspent balance", …). Staff confirms or corrects them, and the result is saved as a new template.

This way a format change costs one short mark-up session, not a code change. Figures that are new and not yet in the system are added to a variable list (§6), not hard-coded per format.

## 5. Reading the uploaded format

| Upload type | Support | How |
|---|---|---|
| **.docx** (Word) | Full: auto-fill | Read in the browser with `JSZip` (MIT) and a small parser over `word/document.xml`. Paragraphs, bold/italic/underline, alignment and tables (including merged cells) are shown in the editor. Every paragraph and table cell remembers its position in the original file, so values can be written back into it (§13.1). The original file is kept unchanged as the base for the filled .docx. |
| **.xlsx** (Excel) | Full: auto-fill, kept as a spreadsheet | Read and written with `ExcelJS`. The workbook is **not** converted into the text editor, so the agency's own formulas keep working. See §9. |
| **.doc** (old Word) | Full, after conversion | Converted **once, when the format is added to the library**, to .docx with LibreOffice (`soffice --headless --convert-to docx`). The converted copy is the library's working file; the original is kept beside it. Without LibreOffice on the server, Staff re-saves it as .docx in Word before adding it. |
| **.xls** (old Excel) | Full, after conversion | Same as .doc: converted once to .xlsx when it is added to the library (`--convert-to xlsx`), then handled as .xlsx. `ExcelJS` cannot read .xls. |
| **PDF with form fields** (fillable PDF) | Full: auto-fill | The PDF's own fields are filled with `pdf-lib`, which the app already uses. The original PDF is kept exactly as it is. See §10. |
| **Text PDF** (no form fields) | Full: auto-fill **on top of the original** | The PDF is shown page by page (`pdfjs-dist`). Values are written at fixed positions on the original pages with `pdf-lib`, so the output looks exactly like the agency's PDF. Label positions are read from the text, which allows suggestions. See §10. |
| **Scanned PDF / image** | Auto-fill on top of the original, without suggestions | Same as a text PDF, but there is no text to read, so Staff places every field by hand. OCR is not planned. |

**In the real sample set** (Appendix B), 16 files are .docx, 3 are .doc, 6 are .xls and 1 is .xlsx; **none is a PDF**. So 9 of the 24 unique files need the one-time conversion, all 9 convert cleanly with LibreOffice, and Word and Excel come first in the build order (§14).

**Recommendation:** ask PIs to upload **exactly the file the agency publishes**, without retyping it. Every type above can be filled. A PDF is filled on top of the original, so the output looks exactly like the agency's form. Retyping a PDF into Word is no longer needed.

## 6. The variable list (data dictionary)

Every figure that can go into a UC is a **named variable** with one defined source. Templates refer to variables by name, never to a raw API field, so a new format never needs code changes, and the same figure always comes from the same place.

Defined in one file, `src/utils/ucVariables.ts` (proposed), each entry has:

```ts
{
  key: "fy_fund_received",
  label: "Fund received during the UC period",
  group: "UC period",
  source: "ledger",            // "ledger" | "project" | "previous_uc" | "formula" | "manual"
  type: "amount",              // "amount" | "text" | "date" | "amount_words"
  synonyms: ["grant received during the year", "amount received", "funds released"],
  resolve: (ctx) => /* value from the UC ledger / project / sanction */,
}
```

Starting set. The **UC period** and **head-wise period** groups need the new Accounts endpoints in Appendix A. Everything else is available today.

| Group | Variables |
|---|---|
| Project | project number, title, PI name, department, funding agency, scheme, start date, end date |
| Sanction | sanction letter no., sanction letter date, total sanction amount |
| Project totals (`/uc-transactions/total-available-amounts`) | total fund received, total committed, total paid, available to commit, available for payment |
| UC period: the FY, since inception, or a custom range picked on the request (Appendix A.1, A.2). A financial year is just the period 1 April – 31 March. | opening balance, received in period, committed in period, paid in period, closing balance, outstanding commitments, cumulative received / committed / paid up to the period end |
| Head-wise period, one set per budget head (Appendix A.3) | head name, opening balance, received, transfers in / out, committed, paid, closing balance |
| Recurring / non-recurring | the same period figures, summed over the heads marked **recurring** or **non-recurring** for this UC. ANRF and others have separate UCs for each. This is one case of the head mapping in §11.2: heads are mapped per UC, only when a format needs it. |
| Previous UC (from Pragati itself) | the last completed UC Request of the same project: its period, and the amounts it certified (closing balance, total utilised), read from that request's frozen values (§12). Formats often ask for "balance as per the last UC". |
| Project-year-wise | the period figures for **each project year** (year 1 = the project start date + 12 months, and so on), as asked for by the "1st Yr / 2nd Yr / 3rd Yr" columns in the DBT, ICMR, BRNS and SERB formats. Calculated with the period endpoints (Appendix A.2, A.3), one call per project year. |
| Month-wise | expenditure per month within the UC period, for the "Month & year / Expenditure incurred" tables in the DST and SERB Statements of Expenditure. Summed in Pragati from the ledger rows of A.1, so no extra endpoint is needed. |
| Fund releases | one row per fund received in the UC period: sanction / release no., date and amount (the "Sanction No. (i) / Date (ii) / Amount (iii)" sub-table of GFR 12-A). Taken from the FUND_RECEIVED rows of A.1 (`refDetails`, `transactionDate`, `fundReceivedAmount`). |
| Interest, refunds, TSA | interest earned, interest deposited back to the agency, unspent balance refunded, and for TSA-mode projects the limit assigned for the FY and "minus assignment". These are in nearly every GFR 12-A and SERB form. Manual until Accounts supplies them (Appendix A.4). |
| Institute | institute name, address, Registrar / Head of Institution / Finance Officer names, PFMS unique code. Constants, kept in one settings record and editable by R&D. |
| Lists from Pragati (Phase 3) | the DBT forms ask for a **manpower list** (name, post, joining / leaving dates, monthly salary, salary paid in the period) and an **assets list** (equipment name, cost). These come from Pragati's own modules (project staff and salary; purchases booked to equipment heads), not from Accounts. They are manual rows until those links are built. |
| Derived | amount in words (any amount), UC date, UC type |
| Manual | anything Accounts cannot supply yet, for example interest earned or refunds to the agency (Appendix A.4). Staff types the value in, and it is marked as manual. When Accounts adds an endpoint for it, the variable's source changes from manual to ledger, and every template using it starts filling automatically. |

**Adding a variable later** means adding one entry to this file, plus an Accounts endpoint if the data is new. Every template can then use it.

## 7. Formulas

Some blanks are calculations, not ledger values, for example:

```
closing_balance      = opening_balance + fy_fund_received - fy_paid
unspent_percentage   = closing_balance / total_fund_received * 100
head_total_received  = sum(head.received)
```

- A field in a template can hold either a variable (`{{fy_paid}}`) or a formula (`= opening_balance + fy_fund_received - fy_paid`).
- Formulas are evaluated with a **safe expression parser** (e.g. `expr-eval`). JavaScript `eval` must never be used, because a template is user-supplied content.
- Allowed: `+ - * / ( )`, numbers, variable names, and `sum()`, `round()`, `min()`, `max()`, `abs()`.
- A formula that references an unknown variable, or divides by zero, shows as an error chip in the editor. It does not silently fill 0.
- Formulas are saved on the template, so the same format always calculates the same way.

## 8. The format library and templates

### 8.1 The format library (stored in MinIO)

Every format file lives in **one shared library**, stored in MinIO, and there is one **`UC Format Template`** record per format. A record is either:

- **File only:** the format is stored but not mapped yet. Picking it opens the mapping step.
- **Ready:** the file plus its field mapping. Picking it fills it immediately.

| Field | Purpose |
|---|---|
| `title` | display name, e.g. "ANRF – UC Recurring (UCR)". **Renaming changes only this field** (see below). |
| `funding_agency` (Link), `scheme` (Data) | grouping in the library, and ranking: the project's own agency comes first |
| `document_type` (Select: UC, UC – Recurring, UC – Non-Recurring, Statement of Expenditure, Other) | what the document is |
| `format_kind` (Word / Excel / PDF) | set from the file |
| `file` | the MinIO object, at `UC_Formats/{record id}/v{version}/{original file name}` |
| `working_file` | for a .doc / .xls format: the converted .docx / .xlsx that is actually filled (§5), stored next to the original |
| `payment_mode` (Select: Any / TSA / RTGS) | SERB / ANRF publish separate TSA and RTGS versions of the same form. The project's PFMS / TSA status ranks the matching version first. |
| `original_file_name`, `file_hash` (SHA-256) | duplicate detection |
| `version`, `previous_version` (Link) | replacing the file creates a new version (see below) |
| `status` (File only / Ready / Retired) | Retired formats are hidden from picking but kept for old UCs |
| `template_html` (Word), `cell_mapping` (Excel), `pdf_mapping` (PDF) | the field mapping (§8.2, §9.1, §10) |
| `fingerprint` (JSON) | used to recognise the format in a PI's upload (§8.3) |
| `source_link` (Data) | where the agency publishes it (e.g. the ANRF downloads page), to check for newer versions |
| `notes` | anything Staff should know when using it |
| `used_count`, `last_used_on` | for spotting unused formats |

**Rules for storing files in MinIO.** MinIO has no real rename (a "rename" is a copy plus a delete), and old UCs keep links to the exact file they were filled from. So:

- **The path uses the record id and version, never the title.** Renaming a format, or moving it to another agency or group, only changes the record. No file is moved, and no old link breaks.
- **The library's "folders" are virtual.** They are groupings by agency and document type, not MinIO folders.
- **Replacing a file** uploads it as a new version at a new path. The old version stays, because UCs filled with it still point to it.
- **Delete** is allowed only for a record that no UC has used. It removes the MinIO object as well. A format that has been used is **retired** instead.
- **Duplicates.** On every upload the file's SHA-256 is compared with the library. If the exact same file is already there, Staff is told ("already in the library as *ANRF – UC Recurring v2*") and that entry is used.

**The library lives under one dedicated MinIO path**, set in site config (`uc_format_library_prefix`, default `UC_Formats/`), so live and test can use different paths. Everything in this section is relative to it.

**First load of the library.** The existing collection (for example `All Formats/`, organised as `Format_<Agency>[_<Scheme>]/[TSA|RTGS]/<file>`) is loaded in one go by a bench command, e.g. `bench --site <site> execute rndopsapp.uc_format_library.import_folder --kwargs '{"path": "…/All Formats"}'`. It reads agency, scheme and payment mode from the folder names, skips exact duplicates by SHA-256, converts .doc / .xls, and registers every file as *File only*. Staff then map them one by one.

**Files put into MinIO directly.** Formats can also be dropped straight into the inbox folder **`UC_Formats/_inbox/`**, for example through the MinIO console. The library page lists them (with `list_prefix`) as **"New files to register"**. Registering one (title, agency, document type) copies it into its library path and removes it from the inbox. `minio.py` already has what this needs (`get`, and MinIO's `CopySource` is imported).

### 8.2 Field markers in the editor

A new TipTap inline node, `ucField`, is added to the editor. It shows up as a coloured chip and is stored in HTML as:

```html
<span data-uc-field="fy_paid" data-format="amount" data-anchor="tbl[1]/tr[4]/tc[3]">₹ 4,20,000.00</span>
<span data-uc-formula="opening_balance + fy_fund_received - fy_paid" data-format="amount" data-anchor="p[12]/blank[1]">…</span>
```

`data-anchor` is where the field sits in the original .docx: a table cell (`tbl[1]/tr[4]/tc[3]`), or the n-th blank (`____`, `……`, `Rs. ___`) in a paragraph. It is what lets the value be written back into the agency's own file (§13.1).

**The agency's wording is locked in the editor.** Staff edits **field values**, not the surrounding text. This keeps the PDF and the filled .docx identical. If a format really needs some text changed per UC (for example a remark line), that text is marked as a **manual text field** at template time, so it flows into both outputs like any other field.

When a template is being built, Staff selects a blank in the document and chooses **Insert field**, then picks a variable or types a formula. The chip's text is replaced by the formatted value whenever the template is filled.

Things the real formats need (Appendix B):

- **Fields on existing text, not only on blanks.** Several agency files still contain old values, for example "FOR THE YEAR 2025-2026", "as on 31-Mar-2027" and "Fund received till 25.10.2025". Staff can select any run of text and turn it into a field, and the old text is replaced on every fill.
- **Blank patterns** include `____`, `……`, `-----` and `20----`, and also empty brackets such as `(20     - 20     )`.
- **Text boxes.** Six of the Word files put headings and blanks in text boxes. Word stores a text box twice, as a modern version and a fallback copy (`mc:AlternateContent`). The reader shows only one copy, and filling writes the value into **both**, so every Word version shows the same thing.
- **Merged cells** (`gridSpan`, `vMerge`) are used for multi-level table headers ("Year-wise Releases → 1st yr / 2nd yr / …") and must be kept on write-back.

For **head-wise tables**, a table row can be marked **"repeat for each budget head"**. That row is copied once per head that has transactions, and filled with that head's values. A total row can use `sum(head.…)`.

### 8.3 Recognising a known format on upload

1. The uploaded .docx is converted and its label texts are collected: table header cells, bold lines, title lines. Text is lower-cased, and numbers and punctuation are stripped.
2. This set is compared with each active template's fingerprint (overlap score).
3. Best match above the threshold → the template is applied. Staff sees "Recognised as *DST – Intermediate UC (2024) v2*" and can switch templates if the match is wrong.
4. No match → the format goes to the suggestion step (§8.4).

### 8.4 Suggestions for an unknown format

For each table cell or line in the uploaded document:

- if its text matches a variable's label or synonym, and
- the next cell (right or below) is empty, or looks like a blank (`____`, `Rs. ……`, `₹`),

then the system proposes a field in that blank. Staff accepts, changes or removes each suggestion, adds any missing fields, and saves the result as a new template. The synonym list improves over time: when Staff maps a new label to a variable, it is offered as a new synonym.

### 8.5 AI assistance (future, optional)

**AI is not needed to build or run this feature.** Phases 1 and 2 use no AI at all. AI may only ever be used for one thing: **suggesting where the fields go in a new format** while a template is being built. It must never be used for the values:

- Every figure comes from the UC Ledger or from a fixed formula (§6, §7). An AI model can produce a wrong number that looks right, and a UC is a financial certificate.
- An AI suggestion is treated exactly like a label-match suggestion (§8.4): Staff accepts, changes or removes it before the template is saved.
- Only free, self-hosted options are considered, so that no project or financial data leaves the institute network. Cloud AI services are out of scope unless the institute approves them separately.

Two free options that run on the institute's own server, in the order to try them:

| Option | What it adds | Hardware | Notes |
|---|---|---|---|
| **1. Small text-matching model**, e.g. `all-MiniLM-L6-v2` (~90 MB) through `sentence-transformers` on the Frappe server | Matches labels by meaning instead of exact words: "Amount released by the agency" ≈ `fy_fund_received`. It replaces the plain synonym lookup in §8.4. | CPU only, a few milliseconds per label | Best value: almost no cost or maintenance. Try this first. |
| **2. Local chat model** through Ollama, e.g. Qwen 2.5 7B or Llama 3.1 8B | Reads the whole converted format and proposes a complete field mapping, including head-wise rows and formulas | About 8 GB RAM. A GPU helps; on CPU only it takes about 30–90 s per document | Only if option 1 is not enough. Accuracy on complex tables varies, and it is one more service to run and update. The prompt gets the format text plus the variable list (§6), and asks for a JSON mapping. Nothing from the ledger is sent. |

**When to consider it:** with 100–200 formats, option 1 is worth adding in Phase 3, because it reduces the mark-up for every new format at almost no cost. Option 2 is only for the case where, even with option 1, Staff still finds new formats slow to map.

### 8.6 Working with 100–200 formats

Because there could be hundreds of formats, the template library has to stay easy to search and must not fill up with near-copies:

- **Maintained by R&D Staff.** Any user with the `staff, RnD` role can create, edit and version templates. No separate admin role is needed.
- **Recognition ranks candidates.** On upload, the three best matches are shown with their match score, the agency's own templates first. Staff picks one or starts a new template.
- **No duplicates.** When a new template is saved, its fingerprint is compared with the existing ones. If it is almost the same as an existing template, Staff is offered **"save as a new version of …"** instead.
- **Library page** (§8.8): search by name, agency or scheme, and see how often each format is used, so unused ones can be retired.
- **Suggestions matter more at this scale.** Label suggestions (§8.4) move into Phase 2, and the small text-matching model (§8.5, option 1) is recommended from the start of Phase 3.

### 8.7 Choosing a format in Prepare UC

For each document (UC, Statement of Expenditure, …), Staff opens **Choose format**, which has three sources:

| Source | What happens |
|---|---|
| **The PI's upload** | The file's SHA-256 is checked against the library. If it is an **exact match**, that library entry is selected automatically. If not, recognition (§8.3) ranks the closest library formats, and Staff can pick one of them or use the PI's file as it is. |
| **From the library** | Search, or browse by agency and document type. The project's funding agency is pre-selected. Each entry shows its status (Ready / File only), its version and when it was last used. |
| **Upload new** | Staff uploads a file from their computer. The duplicate check runs first. |

What happens after choosing:

- **A Ready library format** loads and fills immediately. The ledger values appear in their places, ready for checking.
- **A file-only format, an unmatched PI file, or a new upload** opens in the **mapping step**, with suggestions (§8.4, §10.2), and loads the same way once mapped. Staff then clicks **Save to library**: a new upload becomes a new library entry, and a file-only entry becomes Ready. The next UC that uses that format fills automatically.

The filled document records which library entry **and which version** it used (§12). Later changes to the library never change a UC that has already been filled.

### 8.8 The library page (Staff)

A **UC Format Library** page for `staff, RnD` users:

- **Browse and search:** grouped by funding agency, then by document type. Search by title, agency, scheme or file name. Filter by Word / Excel / PDF and by Ready / File only / Retired.
- **Upload:** one file, or **many at once**, for example to load a whole agency's set (all the ANRF UC and Statement of Expenditure templates) in one go. Each new file is checked for duplicates and starts as *File only*.
- **Rename and edit details:** title, agency, scheme, document type, source link and notes. This never touches the file in MinIO.
- **Replace the file:** for when the agency publishes a new version. It creates a new version, and offers to copy the mapping from the previous version as a starting point.
- **Map / edit mapping:** opens the same mapping step as in Prepare UC.
- **Preview and download** the blank format.
- **Retire / restore.** **Delete**, only if no UC has used it.
- **Inbox:** register files dropped into `UC_Formats/_inbox/`.

## 9. Excel formats (.xlsx)

Some agencies send the UC format as an Excel workbook, often with formulas already in it (column totals, closing balance, percentage utilised). These are handled differently from Word formats.

**Keep it a spreadsheet.** If a workbook were converted into the text editor, its formulas and its grid would be lost. Instead the agency's original file is filled in cell by cell, and its own formulas then calculate the dependent cells.

### 9.1 How it works

1. **Read.** `ExcelJS` (MIT licence) reads the workbook in the browser: sheets, cell values, formulas, merged cells and styles.
2. **Classify every cell:**
   - **label**: text
   - **input**: empty, or a placeholder such as `____` or `Rs.`, and no formula
   - **formula**: has a formula. These cells belong to the agency and are never overwritten.
3. **Map.** An Excel template is a list of cell → variable or formula, for example:
   ```json
   [
     { "sheet": "UC", "cell": "D8",  "field": "fy_fund_received" },
     { "sheet": "UC", "cell": "D9",  "field": "fy_paid" },
     { "sheet": "UC", "cell": "D11", "check": "closing_balance" }
   ]
   ```
   Staff builds the mapping by clicking a cell in the sheet view and choosing a variable, the same way a chip is inserted in a Word format. Recognition (§8.3) and suggestions (§8.4) work the same way. The fingerprint is the sheet names plus the label cell texts, and a suggestion is an input cell next to a matching label.
4. **Fill.** Ledger values are written into the mapped **input cells only**.
5. **Calculate.** For the on-screen preview, the workbook's formulas are evaluated in the browser with an MIT-licensed formula engine (e.g. `fast-formula-parser`). When LibreOffice is available, it does the final calculation as it makes the PDF (§13.2). The filled .xlsx is also marked "recalculate on open", so Excel recalculates it when the PI opens it.

   Without LibreOffice, the browser engine's results **are** the figures printed in the PDF, so the engine must support every function the format uses, including references between sheets (`='Annexure-I'!D20`). If a format uses a function the engine does not support, that cell is flagged when the template is built, and Staff enters its value by hand. A wrong figure is never printed silently.

> Our own formulas (§7) are still available, for blanks the agency left as plain input cells. Where the agency already has a formula, theirs is used.

### 9.2 Cross-checking the agency's formulas against the ledger

When a formula cell in the agency's sheet calculates a figure the ledger also has (closing balance, total expenditure), the template can mark that cell as **check against** a variable (the `"check"` entry above). If the sheet's result differs from the ledger value, the cell is flagged red on the verification screen. This catches wrong inputs, and also mistakes in the agency's own sheet, such as a `SUM` range that misses a row.

### 9.3 Verification screen for Excel

It uses the same two-pane screen as Word (§11). The right pane shows a **sheet view** instead of the editor, with one tab per sheet:

- Filled input cells are chips, with the same click-to-source, override tracking and tick-to-check as Word.
- Formula cells show their calculated value with an **ƒx** marker. Hovering shows the formula. They are locked.
- Only mapped input cells and other empty input cells can be edited.

### 9.4 Things to watch

- **Head-wise rows.** Inserting rows into a workbook can break the agency's formula ranges (`=SUM(D10:D14)`). Templates map heads into the rows the format already provides, and rows are **never inserted automatically**. If the project has more heads than the format has rows, Staff is warned and decides (for example, combining the extra heads into "Others", if the agency allows that).
- **Old .xls and macro-enabled .xlsm files.** Ask for .xlsx. An .xls can be converted once with LibreOffice. Macros are never run.
- **Protected sheets.** Agencies often lock everything except the input cells. Filling only writes input cells, so this usually works. If a needed cell is locked, Staff has to get an unlocked copy.
- **Keep the styling.** Write back with `ExcelJS`. The free edition of SheetJS drops cell styles when it writes a file.

## 10. PDF formats: filling on top of the original

Many agencies publish their formats only as PDF. Turning a PDF back into an editable document is unreliable, so a PDF format is **never converted**. Values are written onto the agency's own pages instead. The output looks exactly like the original, and nothing on the form can shift.

### 10.1 Fillable PDFs (with form fields)

Some PDFs have built-in form fields. `pdf-lib` lists them, with their names and positions. The template maps **field name → variable**, and filling sets each field's value. The filled PDF can be **flattened**, so the values cannot be edited after Staff verifies them.

### 10.2 Plain PDFs (overlay)

Most PDFs have no form fields: the blanks are just lines or empty table cells printed on the page.

1. **Show.** Each page is rendered in the browser with `pdfjs-dist`.
2. **Map.** Staff draws a box where each value goes (a blank line, a table cell) and chooses a variable or formula, exactly as with Word or Excel. The template stores the box:
   ```json
   { "page": 1, "x": 412, "y": 538, "w": 120, "h": 14, "field": "fy_paid", "align": "right", "fontSize": 10 }
   ```
3. **Fill.** `pdf-lib` writes each value into its box on the original page: right-aligned for amounts, and shrunk to fit if it is too long.
4. **Suggestions (text PDFs only).** `pdfjs-dist` also gives the position of every word on the page. A label such as "Expenditure incurred" with an empty space or `______` to its right gives a ready-made suggestion for a box, the same way as §8.4. Recognition (§8.3) uses the page text as the fingerprint.

### 10.3 Things to watch

- **Head-wise tables have a fixed number of rows.** A printed form cannot grow. If the project has more heads than the form has rows, Staff is warned. The template can then name an **overflow rule**: combine the extra heads into the last row ("Others"), or continue them on an annexure page added at the end, if the agency accepts that.
- **Fonts.** Values are written in a standard font (Helvetica) unless the template picks another embedded font. The ₹ sign and Hindi text need an embedded Unicode font. Plan to bundle one (e.g. Noto Sans) instead of falling back to "Rs.".
- **Scanned PDFs** have no text, so they get no suggestions or recognition. The template still works once Staff has placed the boxes.
- **The PDF is both outputs.** For a PDF format there is no separate .docx / .xlsx: the filled PDF is what the PI downloads, prints and signs (§13).

## 11. Staff verification screen: "Prepare UC"

One full-screen modal with two panes side by side:

```
┌────────────────────────────── Prepare UC — 20261116UC06073 ─────────────────────────────┐
│ Template: DST – Intermediate UC v2 ▾  Period: FY 2026-2027 ▾  [Refill]  [Save draft]     │
├───────────────────────────────────────┬─────────────────────────────────────────────────┤
│  UC LEDGER (read-only)                │  UC FORMAT (editor)                              │
│                                       │                                                  │
│  Totals                               │  1. Grant received during the year: [₹ 7,08,000]│
│   Fund received   7,08,000  ◄────────┼──── (click a chip → its source is highlighted)  │
│   Paid               0                │  2. Expenditure incurred:           [₹ 0]        │
│  Head: Overhead                       │  3. Unspent balance:  [= 7,08,000 − 0]           │
│   01-06-2026  FUND_RECEIVED 1,80,000  │                                                  │
│  …                                    │  ⚠ 1 value edited by Staff (was ₹ 4,20,000)      │
├───────────────────────────────────────┴─────────────────────────────────────────────────┤
│  12 of 14 values checked   [ ] I have verified every value against the ledger           │
│                                   [Download PDF]   [Mark verified & save]                │
└──────────────────────────────────────────────────────────────────────────────────────────┘
```

- **Left pane** reuses the UC Ledger report (`UCLedgerModal` data and HTML) for the same project and UC period.
- **Right pane** shows the document filled in: the TipTap editor (Word), the sheet view (Excel, §9.3), or the original PDF pages with the value boxes drawn on them (PDF, §10). Staff can edit any value.
- **Several documents** (UC, Statement of Expenditure, …) appear as tabs above the right pane, each with its own checklist.
- **Every filled value is a chip.** Clicking it highlights where the value came from in the ledger (the totals line, the head row, or the inputs of the formula).
- **Overrides are tracked.** If Staff types over a filled value, the chip turns amber and keeps the original value, so the PI and the approvers can see what was changed by hand.
- **Checking:** each chip can be ticked as checked. **Mark verified & save** is enabled only when every chip is ticked and the confirmation box is checked.
- **Refill from ledger** re-reads the ledger, for example after Accounts posts a late entry, and reports which values changed.

### 11.1 PI review and corrections

The PI **cannot edit** the filled UC. Staff prepares it, and Staff is the only one who changes it. This keeps every figure traceable to one person who checked it against the ledger.

1. **PI review.** At **Pending PI Verification** the PI sees every document read-only, with its values, and can download the PDF and the filled .docx / .xlsx.
2. **Mistake found → Put Back.** The PI uses the existing **Put Back**, with a comment saying what is wrong (for example, "Head-wise table: Consumables paid should include the March bill"). The request goes back to **Pending Staff Review**.

   *Implementation note:* the generic Put Back (`rndopsapp/put_back_action.py`) walks the workflow backwards. From Pending PI Verification it would offer both "Pending Staff Review" and "Draft". Add `("UC Request", "Pending PI Verification"): ["Pending Staff Review"]` to `PUT_BACK_STATE_OVERRIDES`, so the PI can only send it back to Staff for correction.
3. **Staff corrects.** Put Back unfreezes the documents. Staff fixes the values, marks heads, refills from the ledger or changes the template, as needed. Every value that changed since the last verified copy is highlighted and has its tick cleared. **Forward to PI** stays blocked until Staff re-checks those values and marks the documents verified again.
4. **Forward again.** The PI gets the corrected copy. Values that changed since the copy the PI put back are highlighted for the PI as well, so the PI can see that the correction was made.
5. **History.** Each verified copy is kept, numbered *Copy 1, Copy 2, …*, with its date, so it is always clear which copy the PI signed.

### 11.2 Mapping project heads to the format's rows and groups

The project's budget heads (from the ledger) almost never match the format's own wording, and the formats group heads in different ways. The real formats (Appendix B) show three kinds of grouping:

| Kind | Example | Defined in the template as |
|---|---|---|
| **Agency head rows** | BRNS SA: Equipment, Staff Salaries, Tech. Assistance, Consumables, Travel, Contingencies, HRA/MA, Overheads. DBT: Equipments / Manpower / Consumables / Travel / Contingency / Overhead. ICMR: Salaries, Contingencies (Non-recurring / Recurring), Travel, Overhead, Others. | one group per pre-printed row |
| **Recurring / non-recurring** | ANRF / SERB / DST UC_R and UC_NR, DBT "A. Non-recurring / B. Recurring" | two groups |
| **GFR 12-A grant-in-aid type** | Grant-in-aid – General / Salary / Creation of capital assets | three groups |

Each template declares its **group sets**. Each set is a list of named groups, with the format's own words. One template can use several sets (DBT uses agency rows and recurring / non-recurring at the same time).

Budget heads are **not** classified in advance. They are mapped **per UC, only when a format needs it**:

1. **When it is asked.** If any document uses a group set, Prepare UC shows a **Map heads** step before filling. There is one column per set, and one row per project head with activity in the UC period. Each cell is a choice from that set's groups. Several heads may go into one group (for example, two consumables heads into "Consumables"). Every head must go somewhere: if the agency has no matching row, it goes into the format's "Others" or "Contingencies" row, as the agency's rules require.
2. **Pre-selection.** If an earlier UC of the same project mapped the heads **for the same template**, those choices are pre-selected. If not, a head whose name exactly matches a group (ignoring case, e.g. "Travel" → "Travel") is pre-selected but marked *suggested*. Nothing else is guessed. Staff confirms every row.
3. **Calculation.** A group's figure is the sum of the figures of the heads mapped to it, for example `group("Consumables").paid = sum(head.paid for heads in Consumables)`. Groups with no heads show 0.
4. **Nothing is filled from an incomplete mapping.** While any head is unmapped, the fields of that set show **"map heads"** instead of a number.
5. **Only Staff maps the heads**, during preparation. If the PI disagrees, they put the request back (§11.1). Changing a mapping recalculates the affected fields, and those fields need re-checking.
6. **A check that catches mistakes.** For every set, the groups must add up to the project total for every figure. If they do not, the verification screen flags it.

## 12. What is saved on the UC Request

On `UC Request` itself:

| Field | Purpose |
|---|---|
| `uc_period_kind` (Select: Financial year / Since inception / Custom) | how the period was chosen (picked by the PI, editable by Staff) |
| `uc_period_from` / `uc_period_to` (Date) | the UC period. For a financial year this is 1 April – 31 March. For since inception, `from` is the sanctioned letter date (the project start date if there is none). |
| `uc_documents` (Table → `UC Filled Document`) | one row per format document (UC, Statement of Expenditure, …) |
| `head_mapping` (JSON) | per template and group set, which group each head was mapped to for this UC (§11.2), e.g. `{"<template>": {"budget_type": {"7": "Recurring"}, "agency_rows": {"7": "Consumables"}}}`. Frozen with the snapshot. The next UC of the same project reads it to pre-select. |
| `staff_prepared_uc` (existing Attach) | one combined PDF of all the documents, which the PI prints and signs |

New child doctype **`UC Filled Document`**, one row per document:

| Field | Purpose |
|---|---|
| `document_title` | e.g. "UC – Recurring", "Statement of Expenditure" |
| `source_file` | the format file actually used: the PI's upload, the library file, or Staff's upload |
| `uc_format_template` (Link → UC Format Template) | the library entry used, and its version (§8.7) |
| `format_kind` (Select: Word / Excel / PDF) | how this document is filled |
| `filled_html` (Long Text) | the document as shown on screen (Word and Excel), used for the browser PDF route |
| `filled_file` (Attach) | the filled agency file: .docx, .xlsx, or the filled PDF for PDF formats |
| `filled_pdf` (Attach) | this document's PDF |
| `filled_values` (JSON) | snapshot of every field: variable or formula, value, source, and any manual override with the original value |
| `verified_copies` (JSON) | each earlier verified copy: copy number, date, verifier, and its `filled_values` and PDF. Used to highlight what changed after a Put Back (§11.1). |
| `verified_by` / `verified_on` | Staff verification of this document |

The library record `UC Format Template` is described in §8.1.

**Snapshot rule:** once verified, the filled UC is **frozen**. Later ledger changes do not alter a UC already sent to the PI. To change it, the request is put back to Staff, who refills it and verifies it again.

## 13. Output to the PI

The PI gets two files, both generated when Staff marks the UC verified, and both containing exactly the same figures:

| File | Purpose |
|---|---|
| **PDF** | What the PI prints, signs and sends offline. This is the copy the agency receives. |
| **Filled .docx / .xlsx** | The agency's own file with the values filled in, for the PI's records or wherever a soft copy is asked for. For a **PDF format** the filled PDF is this file, and there is nothing separate. |

### 13.1 The filled .docx / .xlsx

The agency's **original file** is filled, so its layout, fonts, logos, headers and footers, page setup and (for Excel) formulas are all kept as they were.

- **Word:** each field's value is written into the original `word/document.xml` at the field's anchor (§8.2): the table cell's text, or the blank in the paragraph, replaced with the value. Head-wise "repeat" rows are copied as table rows (`w:tr`) in the original table. The file is re-zipped with `JSZip`.
- **Excel:** values are written into the mapped input cells with `ExcelJS` (§9). Formula cells are untouched, and the workbook is set to recalculate on open.

### 13.2 The PDF: two routes

**PDF formats** need neither route: the filled PDF from §10 *is* the PDF, identical to the agency's form. The two routes below apply to Word and Excel formats.

LibreOffice may or may not be available on the server, so the PDF must work without it:

| Route | When | How | Result |
|---|---|---|---|
| **A. LibreOffice** (preferred) | LibreOffice installed on the Frappe server | The filled .docx / .xlsx (§13.1) is converted on the server: `soffice --headless --convert-to pdf`. | The PDF is **identical** to the downloadable file: real page breaks, headers and footers on every page, the Excel print area and page setup, and formulas recalculated. |
| **B. Browser** (fallback) | No LibreOffice, or the conversion fails | `filled_uc_html` is laid out on A4 pages in the browser and turned into a PDF (html2canvas + jsPDF, as today). | Same figures. The layout is close to the original file but not identical: Word headers and footers are re-added only if the template defines them. |

A site setting `uc_pdf_engine` (`libreoffice` / `browser`) chooses the route. If route A fails, the system falls back to route B and shows Staff a note.

**Route B must not cut through text.** Today's `htmlToPdfBytes` takes one tall image of the page and slices it every A4 height. On a 3–5 page UC that can split a table row or a line of text across two pages. Route B therefore paginates **before** rendering:

1. It measures the blocks (paragraphs, table rows) and fills each A4 page with whole blocks only.
2. A table that continues onto the next page repeats its header row there.
3. Page breaks the agency inserted by hand (kept as markers when the .docx is read) start a new page.
4. Each page is rendered and added to the PDF on its own, with a "Page x of y" footer.

### 13.3 Long and multi-sheet formats

| Format | Opening and filling | PDF |
|---|---|---|
| **Word, 3–5 pages** | The whole document opens in the editor as one continuous, scrollable document. Fields can be on any page. The filled .docx keeps the original pagination, because it is the original file. | Route A: same pages as the .docx. Route B: paginated as in §13.2. Word decides page breaks only when it displays a file, so route B's page breaks may fall slightly differently. |
| **Excel, 4–5 sheets** | Every sheet loads, hidden ones included, with one tab per sheet in the sheet view. Mappings name their sheet, so values can go into any sheet. Unmapped sheets are kept unchanged. Formulas that link sheets are resolved in the preview (§9.1). | Route A: every visible sheet is printed with its own print area and orientation, all in one PDF. Route B: each visible sheet starts on a new page, using the sheet's orientation and print area where it is set. |

Files of this size (a few pages, a few sheets) are small for these libraries. Performance is not a concern.

## 14. Build plan

> **Status (27 Nov 2026):** on `feature/uc-format-library` (frontend and backend).
> - **M1 built:** library, first-load import, Choose format.
> - **M2 built:** Word reader with anchors (all 19 sample Word files read), Prepare UC screen (ledger figures beside the filled document, field inspector, head groups, checklist, Mark verified), fill engine (period figures worked out from the UC ledger rows per FY, so custom periods already work), safe formulas, and **Save layout to library** brought forward from Phase 2 so a Ready format fills on pick. Staff can set the UC period in Prepare UC for requests made before the period field existed.
> - **M3 built:** filled .docx written into the agency's own file (only `word/document.xml` changes; text boxes filled in both Word copies), PDF by LibreOffice on the server when installed (route A) or paginated in the browser (route B), numbered verified copies with their values, combined PDF as "UC Prepared by R&D Office", Forward to PI blocked until every document is verified with files (site config `uc_documents_required` also blocks requests with no documents), PI's Put Back from Pending PI Verification goes to Staff only, PI's read-only view highlights what changed since the copy put back.
> - **Not tested in a browser yet:** the Prepare UC screen and the browser PDF route (html2canvas). Everything else was tested against the real formats, live Accounts data and LibreOffice.
> - **Excel formats built (Dec 2026):** sheet view in Prepare UC and Set up fields (tabs, merged cells, column widths), fields on cells, the agency's formula cells locked and recalculated live from the filled values (SUM/MIN/MAX/ROUND/ABS, ranges, arithmetic); filled .xlsx with the field cells set, formulas kept and their new results stored as each formula's saved value (LibreOffice shows saved values without recalculating); PDF by LibreOffice, else landscape in the browser, one page per sheet. All 7 sample Excel formats read.
> - Left for Phase 2: the MinIO inbox, recognition, project-year / month-wise figures. Record names use their own series `UCF-#####`; the `format:` naming style shares one counter across doctypes.

**Before Phase 1: ask Accounts for the endpoints in Appendix A.** Until A.1–A.3 exist, Phase 1 can use the existing endpoints, but only for "financial year" and "since inception" periods.

The order follows the real format set (Appendix B): **Word first** (19 of 24 files, after converting the 3 .doc files), **then Excel** (7 files), and **PDF last** (none in the set; only some agency websites, such as ANRF's, offer PDFs).

**Phase 1: fill and verify Word formats (usable on its own)**
- **M1 – Library:** the format library under the dedicated MinIO path (§8.1): record, storage, library page (single and bulk upload, rename and edit details, replace → versions, retire / delete, duplicate check), the **first-load import** of `All Formats/` with .doc / .xls conversion, and **Choose format** in Prepare UC (§8.7).
- **M2 – Word filling:** `.docx` reader (`JSZip` + parser, with anchors back to the original file, text boxes and merged cells), the TipTap table extensions (`@tiptap/extension-table`, `-row`, `-cell`, `-header`, version 3.32.2) and the `ucField` node, fields on blanks and on existing text, `ucVariables.ts` (§6) on the current UC Ledger services, **head mapping** (§11.2), the Prepare UC side-by-side screen, the checklist and override tracking.
- **M3 – Outputs and workflow:** the filled .docx (§13.1), the PDF (route A where LibreOffice is installed, else route B with proper pagination, §13.2), several documents per request (`UC Filled Document`) and the combined PDF, the new UC Request fields (§12), Forward gated on verification, PI read-only review and Put Back to Staff (§11.1).
- In Phase 1, a document's mapping is made on the request. Saving it to the library comes in Phase 2.

**Phase 2: reuse, formulas and Excel**
- Mappings saved in the library (**Save to library**), so a Ready format fills on pick. Copying the mapping to a new version. The MinIO inbox (§8.1).
- Format recognition with ranked candidates (including the TSA / RTGS preference), the duplicate check, and the library list (§8.3, §8.6).
- Label/synonym-based field suggestions for unknown formats (§8.4).
- Formula fields with the safe evaluator (§7), project-year-wise and month-wise figures (§6), and repeating head-wise rows.
- Excel formats (§9): read and write with `ExcelJS`, cell mapping, sheet view, cross-checks, and the filled .xlsx + PDF. The real Excel formats use almost no formulas of their own (three `SUM`s in total, none across sheets), so most calculated cells use our formulas (§7).

**Phase 3: suggestions and extras**
- PDF formats (§10): fillable PDFs and overlay boxes, for agencies that only publish PDFs.
- Lists from Pragati for the DBT manpower and assets forms (§6).
- Small text-matching model for better suggestions (§8.5, option 1).
- Only if still needed: a local chat model for complete mapping suggestions (§8.5, option 2).

## 15. Decisions and open questions

**Decided**

- **Sample formats received:** 26 files (24 unique) in `All Formats/`, surveyed in Appendix B. In live they are kept under one dedicated MinIO path, and Staff adds new formats there through the library page so they can be reused without downloading or uploading again (§8.1).
- **Many formats.** There could be 100–200 formats, and the number keeps growing. The template library is built for that scale (§8.6).
- **UC period.** A UC can cover a financial year, the period since inception, or a custom date range. Accounts will be asked for the period endpoints (Appendix A).
- **Missing figures.** Figures the ledger does not have come from a new Accounts endpoint or from a manual field (§6, Appendix A.4).
- **Templates** are maintained by R&D Staff.
- **Format library in MinIO.** All formats are kept in one library. Staff picks a format from it, uses the PI's upload, or uploads a new one, and manages the library (rename, details, versions, retire) on a library page (§8.1, §8.7, §8.8).
- **Head mapping:** heads are not classified in advance. When a format needs the agency's head rows, recurring / non-recurring, or the GFR grant-in-aid types, Staff maps the project's heads for that UC, and the group totals are calculated from that mapping (§11.2).
- **The PI cannot edit.** The PI reviews and downloads. If anything is wrong, they put it back with a comment. Staff corrects, re-verifies and forwards again (§11.1).
- **Physical copy only.** The PI does not upload a scan. They sign and send the physical copy, then save and forward online.
- **The signed printout (PDF) is what goes to the agency.** The **filled .docx / .xlsx** is also required as a download, made from the agency's original file (§13.1).
- **LibreOffice can probably be installed.** The PDF is planned on LibreOffice (route A), with the browser route B as the fallback (§13.2).

**Open**

1. **More formats:** the first 24 are surveyed (Appendix B). Any agency not in `All Formats/` yet (for example other ministries' schemes) is added through the library page as it arrives. No list is needed up front.
2. **Accounts answers** to the questions in Appendix A.5.

## Appendix A. Accounts endpoints needed

Send this section to the Accounts team. The endpoints extend the existing `/api/uc-transactions` family and follow its conventions:

- The same row shape as `/uc-transactions`.
- Rejected and cancelled rows are listed but do not change balances.
- Loan rows are excluded.
- Errors return `{ "error": "message" }` with a 4xx/5xx status.
- Dates are `YYYY-MM-DD`. Amounts are numbers in rupees.

`fromDate` and `toDate` are both optional in A.1–A.3:

| Case | `fromDate` | `toDate` |
|---|---|---|
| Since inception | omitted | given (or omitted for "up to today") |
| A financial year | `YYYY-04-01` | `(YYYY+1)-03-31` |
| A custom range | any date | any date on or after `fromDate` |

### A.1 Ledger for a period, one budget head

```
GET /api/uc-transactions/period?projectNumber=2627C-0090-CIEN0953TAVE&accountHeadId=7&fromDate=2026-04-01&toDate=2026-12-31
```

Returns the same array as `GET /api/uc-transactions`, limited to transactions dated within the period, sorted by date and then transaction id. When `fromDate` is given, the first row is an `OPENING_BALANCE` row dated `fromDate`, carrying the balances as at the end of the previous day. All running balances continue from it.

```json
[
  { "transactionType": "OPENING_BALANCE", "transactionDate": "2026-04-01", "particulars": "Opening balance",
    "fundReceivedAmount": null, "commitAmount": null, "paymentAmount": null,
    "commitableBalance": 250000, "paymentBalance": 310000, "balance": 310000, "status": null, "...": "..." },
  { "transactionType": "FUND_RECEIVED", "transactionDate": "2026-06-01", "fundReceivedAmount": 108000, "...": "..." }
]
```

### A.2 Project totals for a period

```
GET /api/uc-transactions/total-available-amounts/period?projectNumber=…&fromDate=…&toDate=…
```

```json
{
  "projectNumber": "2627C-0090-CIEN0953TAVE",
  "fromDate": "2026-04-01",
  "toDate": "2026-12-31",
  "openingBalance": 310000,
  "fundReceived": 708000,
  "committed": 150000,
  "paid": 120000,
  "closingBalance": 898000,
  "outstandingCommitments": 30000,
  "cumulative": {
    "totalFundReceived": 1508000,
    "totalCommitted": 640000,
    "totalPaid": 610000
  }
}
```

- `openingBalance`: unspent balance at the start of the period (0 when `fromDate` is omitted).
- `fundReceived`, `committed`, `paid`: within the period.
- `closingBalance` = `openingBalance + fundReceived − paid`.
- `outstandingCommitments`: committed but not yet paid, as at `toDate`.
- `cumulative`: from inception up to `toDate`.

### A.3 Head-wise summary for a period

Many formats have a head-wise table. One call returns every head, instead of one A.1 call per head:

```
GET /api/uc-transactions/head-summary?projectNumber=…&fromDate=…&toDate=…
```

```json
[
  { "accountHeadId": 7, "accountHeadName": "GST",
    "openingBalance": 0, "fundReceived": 108000, "transferIn": 0, "transferOut": 0,
    "committed": 0, "paid": 0, "closingBalance": 108000, "outstandingCommitments": 0 }
]
```

- `closingBalance` = `openingBalance + fundReceived + transferIn − transferOut − paid`.
- Heads with no activity and a zero balance in the period are left out.

### A.4 Other figures, only if Accounts records them

Some formats ask for figures that may not be in the ledger. Where Accounts records them, add them to A.1 (as new `transactionType` values) and as fields in A.2 and A.3. Where it does not, Pragati uses a manual field.

| Figure | Suggested `transactionType` | Field in A.2 / A.3 |
|---|---|---|
| Interest earned on the grant | `INTEREST` | `interestEarned` |
| Unspent amount refunded to the agency | `REFUND` | `refunded` |
| Interest deposited back to the agency / Bharat Kosh | `INTEREST_REFUND` | `interestRefunded` |
| Other receipts (e.g. sale of scrap or assets) | `OTHER_RECEIPT` | `otherReceipts` |
| TSA projects: limit assigned for the FY | (not a transaction) | `limitAssigned` |
| TSA projects: assignment withdrawn ("minus assignment") | `ASSIGNMENT_WITHDRAWN` | `assignmentWithdrawn` |

Interest earned and interest deposited back appear in **every GFR 12-A form** in the sample set (DST, SERB / ANRF), and the TSA fields in every SERB / ANRF TSA form. They are worth asking for first.

### A.5 Questions for Accounts

1. **PFMS projects:** the existing financial-year endpoint starts PFMS balances from 0 instead of carrying an opening balance. Should A.1–A.3 do the same for PFMS projects, or carry the real opening balance?
2. **Committed but unpaid:** should a commitment made inside the period but paid after `toDate` count in `committed` for the period? (Proposed: yes; it then also appears in `outstandingCommitments`.)
3. **Fund transfers between heads:** confirm they net to zero at project level (so A.2 has no transfer fields), and appear only in A.3.
4. **Which figures from A.4 are recorded today?**

## Appendix B. Survey of the sample formats

The collection at `/home/rndops/Desktop/frappe_dev/All Formats` was surveyed read-only on 27 Nov 2026: 26 files in 9 agency / scheme folders. **24 are unique**: the SERB NPDF-PDR and SERB TARE Utilization Certificates (TSA and RTGS) are byte-for-byte identical, exactly the case the library's duplicate check is for.

| Agency / scheme | Files | Notes |
|---|---|---|
| BRNS | Form-III UC (.docx), Form-IV Statement of Accounts (.docx) | SA: one 26-row table, year 1 and year 2 blocks with **pre-printed head rows** (Equipment … Overheads, Interest Earned), column formulas in the headers ("Total (4+5)") |
| DBT | UC (.doc), Consolidated SoE ×2 (.docx), Assets Acquired (.doc), Manpower Staffing (.doc) | UC is paragraphs only, with no table. Consolidated SoE has a 15-column year-wise table (releases and expenditure for years 1–4) with Non-recurring / Recurring sections. Manpower and assets need **lists** (§6). Text boxes in the SoE. |
| DBT – RA | UC and SoE (.docx) | 12 text boxes. Particulars table (brought forward, received, interest, expenditure, refund, carried forward). |
| DST | UC recurring, UC non-recurring (.docx), SoE (.xls) | GFR 12-A. 9-column table (unspent balance, interest earned, interest deposited back, grant received with sanction no / date / amount, total, expenditure, closing balance) and grant-in-aid General / Salary / Capital assets. Very heavy markup (2 MB `document.xml`). The SoE has a month-wise table and `SUM` formulas. |
| ICMR | Annual Statement of Accounts (.docx) | Head rows with year-wise columns (I / II / III year), 10 vertical merges |
| SERB / ANRF – Physical | UC R, UC NR (.docx), SoE (.xls) | GFR 12-A, like DST |
| SERB / ANRF – NPDF-PDR, TARE | RTGS and TSA versions: UC (.docx) + SoE (.xls) each | TSA UCs use "Funds assigned / Minus assignment / Total / Actual expenditure / Closing balance". The SoE has a month-wise sheet and a head-wise year 1–4 sheet. |
| SERB / ANRF – TSA | UC R, UC NR (.docx), SoE (.xlsx) | The files still hold **old values** ("2025-2026", "31-Mar-2027"), not blanks |

**What it changed in this design**

- No PDFs, so Word comes first and PDF last (§14). 9 files are .doc / .xls and are converted once when added to the library (§5). All 9 converted cleanly with LibreOffice in the survey.
- Agencies print their own head rows, so project heads are mapped to the format's groups per UC (§11.2). Recurring / non-recurring is one case of this.
- Fields must also sit on existing text, not only on blanks. Dash and bracket blanks, text boxes (stored twice by Word) and merged cells must be handled (§8.2).
- New figure groups (§6): project-year-wise, month-wise, fund releases, interest / refund / TSA, institute constants, and the DBT staff and assets lists.
- The Excel formats are simple: 2 sheets each (one landscape page per sheet, fit to width), and only three `SUM` formulas in total. Most calculated cells use our formulas (§7).
- Interest earned / deposited back and the TSA fields are in most forms, so they are the first things to ask Accounts for (Appendix A.4).
