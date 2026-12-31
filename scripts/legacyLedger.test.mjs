// Run: node scripts/legacyLedger.test.mjs
//
// The parser's fixtures hold real project data, so they are never copied into this repo. They are
// read from the ledger_totals folder; set LEGACY_LEDGER_FIXTURES to use another path.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseLedger, workbookHeads } from "../src/utils/legacyLedger.ts";

const FIXTURES =
    process.env.LEGACY_LEDGER_FIXTURES ||
    "D:/Office Work/merging_excel_2_pi_on_pragati_empInitials/ledger_totals/fixtures.json";

// Amounts may differ by a paisa because Python and JavaScript round differently.
const assertMatches = (got, want, where) => {
    if (typeof got === "number" && typeof want === "number") {
        assert.ok(Math.abs(got - want) <= 0.01 + 1e-9, `${where}: got ${got}, expected ${want}`);
        assert.ok(!Object.is(got, -0), `${where}: is -0`);
    } else {
        assert.deepEqual(got, want, where);
    }
};

const cases = JSON.parse(readFileSync(FIXTURES, "utf8"));
assert.ok(cases.length >= 33, `expected at least 33 fixtures, found ${cases.length}`);
for (const { name, rows, expected, expected_sections: sections } of cases) {
    const got = parseLedger(rows);
    for (const [key, want] of Object.entries(expected)) assertMatches(got[key], want, `${name}: ${key}`);
    if (!sections) continue;
    assert.equal(got.sections.length, sections.length, `${name}: number of blocks`);
    sections.forEach((section, n) => {
        for (const [key, want] of Object.entries(section)) {
            assertMatches(got.sections[n][key], want, `${name}: block ${n} ${key}`);
        }
    });
}

// ---- What the page lists. All rows below are invented.
const HEAD = ["SL. NO", "DATE", "PARTICULARS", "RECEIVED", "COMMITTED", "COMMITABLE BALANCE", "PAYMENT", "ACTUAL BALANCE"];
const ledger = (received, paid, committed = paid) => [
    HEAD,
    [1, "01.01.2001", "Grant", received, null, received, null, received],
    [2, "02.01.2001", "Bill", null, committed, received - committed, paid, received - paid],
];
const sheet = (name, rows, truncated = false) => ({ name, rows, truncated });
const labels = (result) => result.heads.map((head) => `${head.label}:${head.kind}`);

// One line per ledger sheet; notes and other non-ledger sheets are left out
const plain = workbookHeads([
    sheet("Travel", ledger(100.5, 40)),
    sheet("Blank", [HEAD]),
    sheet("Notes", [["Utilisation certificate"]]),
]);
assert.deepEqual(labels(plain), ["Travel:figures", "Blank:empty"]);
assert.equal(plain.heads[0].figures.balance, 60.5);

// Committed unpaid never drops below 0, and a negative balance is kept
const overpaid = workbookHeads([sheet("Travel", ledger(100, 150, 120))]).heads[0].figures;
assert.equal(overpaid.committedUnpaid, 0);
assert.equal(overpaid.balance, -50);

// A repeated sheet and a sheet that sums the others are left out, and named
const repeats = workbookHeads([
    sheet("A", ledger(100, 40)),
    sheet("B", ledger(300, 70)),
    sheet("A copy", ledger(100, 40)),
    sheet("C", ledger(900, 10)),
    sheet("A+B", ledger(400, 110)),
]);
assert.deepEqual(labels(repeats), ["A:figures", "B:figures", "C:figures"]);
assert.deepEqual(repeats.repeatedSheets, ["A copy", "A+B"]);

// A stacked sheet gives one line per block, without blocks already listed from another sheet
const stacked = workbookHeads([
    sheet("Travel", ledger(100, 40)),
    sheet("Final", [["Travel"], ...ledger(100, 40), ["Equipment"], ...ledger(500, 200)]),
]);
assert.deepEqual(labels(stacked), ["Travel:figures", "Equipment:figures"]);
assert.equal(stacked.heads[1].sheetName, "Final");

// Refused sheets carry a reason and no figures; a cut sheet is refused even if it balances
const refused = workbookHeads([
    sheet("Cut", ledger(100, 40), true),
    sheet("Broken", [...ledger(100, 40), [3, null, "Late bill", null, null, null, 25, null]]),
]);
assert.deepEqual(refused.heads.map((head) => [head.reason, "figures" in head]), [
    ["truncated", false],
    ["balance_mismatch", false],
]);

// Text in COMMITTED withholds only Committed unpaid
const badCommitted = ledger(100, 40);
badCommitted[2][4] = "see note";
const partly = workbookHeads([sheet("Travel", badCommitted)]).heads[0].figures;
assert.equal(partly.committedUnpaid, null);
assert.equal(partly.used, 40);

console.log(`legacyLedger: ${cases.length} fixtures and the workbook checks passed`);
