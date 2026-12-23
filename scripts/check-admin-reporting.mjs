import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import ts from "typescript";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
function load(name) {
  const compiled = ts.transpileModule(
    fs.readFileSync(path.join(root, name), "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS } },
  ).outputText;
  const sandboxModule = { exports: {} };
  vm.runInNewContext(compiled, {
    exports: sandboxModule.exports,
    module: sandboxModule,
    require: () => ({ AUDIT_EVENT_TYPES: {} }),
    Date,
  });
  return sandboxModule.exports;
}
const { parseAdminFreeToolsFilters: parse } = load(
  "src/lib/admin-free-tools-filters.ts",
);
assert.equal(
  parse({ start: "2026-01-01", end: "2026-01-01", view: "recent" }).start,
  "2026-01-01",
);
assert.equal(
  parse({ start: "2026-02-30", end: "2026-03-01" }).start,
  undefined,
);
assert.equal(
  parse({ start: "2026-03-02", end: "2026-03-01" }).start,
  undefined,
);
assert.equal(parse({ start: "2026-01-01" }).start, undefined);
assert.equal(
  parse({ start: "2999-01-01", end: "2999-01-02" }).start,
  undefined,
);
assert.equal(
  parse({ start: "2020-01-01", end: "2026-01-01" }).start,
  undefined,
);
assert.equal(parse({ view: "invalid" }).view, "top");
assert.equal(parse({ view: "exhausted" }).view, "exhausted");
const repo = load(
  "src/server/repositories/platform-admin-dashboard.repository.ts",
);
for (const fn of ["listRecentProfileSignups", "listRecentPayoutAuditEvents"]) {
  let rows = [
    { created_at: "2026-01-01T22:59:59Z" },
    { created_at: "2026-01-01T23:00:00Z" },
    { created_at: "2026-01-02T23:00:00Z" },
  ];
  const q = {
    select() {
      return q;
    },
    in() {
      return q;
    },
    order() {
      return q;
    },
    limit() {
      return q;
    },
    gte(key, value) {
      rows = rows.filter((row) => row[key] >= value);
      return q;
    },
    lt(key, value) {
      rows = rows.filter((row) => row[key] < value);
      return q;
    },
    returns() {
      return { data: rows, error: null };
    },
  };
  const result = await repo[fn]({ from: () => q }, 10, {
    startInclusive: "2026-01-01T23:00:00Z",
    endExclusive: "2026-01-02T23:00:00Z",
  });
  assert.equal(result.length, 1);
  assert.equal(result[0].created_at, "2026-01-01T23:00:00Z");
}
console.log(
  "PASS: date validation, user views and start-inclusive/end-exclusive activity bounds",
);
