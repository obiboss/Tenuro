import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function load(file, dependencies = {}) {
  const source = fs.readFileSync(path.join(project, file), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const sandboxModule = { exports: {} };
  vm.runInNewContext(compiled, {
    module: sandboxModule,
    exports: sandboxModule.exports,
    require(name) {
      if (name in dependencies) return dependencies[name];
      throw new Error(`Unexpected import ${name}`);
    },
    Set,
    Date,
  });
  return sandboxModule.exports;
}
function database(tables, failedTable) {
  return {
    from(table) {
      let rows = tables[table] ?? [];
      const q = {
        select() {
          return q;
        },
        order() {
          return q;
        },
        eq(key, value) {
          rows = rows.filter((row) => row[key] === value);
          return q;
        },
        is(key, value) {
          rows = rows.filter((row) => row[key] === value);
          return q;
        },
        in(key, values) {
          rows = rows.filter((row) => values.includes(row[key]));
          return q;
        },
        then(resolve, reject) {
          return Promise.resolve({
            data: rows,
            error:
              table === failedTable ? new Error("Database unavailable") : null,
          }).then(resolve, reject);
        },
      };
      return q;
    },
  };
}
const { getUnavailableUnitIds } = load(
  "src/server/repositories/unit-availability.repository.ts",
  {
    "./existing-tenant-claims.repository": {
      getOpenExistingTenantClaimUnitIds: async () => ["open-claim"],
    },
  },
);
const fixtures = {
  tenancies: [
    {
      unit_id: "occupied-stale-status",
      landlord_id: "owner",
      tenancy_status: "active",
      deleted_at: null,
      archived_at: null,
    },
    {
      unit_id: "ended",
      landlord_id: "owner",
      tenancy_status: "ended",
      deleted_at: null,
      archived_at: null,
    },
    {
      unit_id: "archived",
      landlord_id: "owner",
      tenancy_status: "active",
      deleted_at: null,
      archived_at: "2026-01-01",
    },
    {
      unit_id: "other-owner",
      landlord_id: "someone-else",
      tenancy_status: "active",
      deleted_at: null,
      archived_at: null,
    },
  ],
  tenants: [
    {
      unit_id: "under-review",
      landlord_id: "owner",
      onboarding_status: "submitted_for_landlord_review",
      deleted_at: null,
    },
    {
      unit_id: "deleted",
      landlord_id: "owner",
      onboarding_status: "submitted_for_landlord_review",
      deleted_at: "2026-01-01",
    },
    {
      unit_id: "rejected",
      landlord_id: "owner",
      onboarding_status: "rejected",
      deleted_at: null,
    },
  ],
};
(async () => {
  const unavailable = await getUnavailableUnitIds(database(fixtures), "owner");
  assert.deepEqual([...unavailable].sort(), [
    "occupied-stale-status",
    "open-claim",
    "under-review",
  ]);
  await assert.rejects(
    () => getUnavailableUnitIds(database(fixtures, "tenancies"), "owner"),
    /Database unavailable/,
  );
  await assert.rejects(
    () => getUnavailableUnitIds(database(fixtures, "tenants"), "owner"),
    /Database unavailable/,
  );
  const { getVacantUnitsForLandlord } = load(
    "src/server/repositories/units.repository.ts",
    {
      "./unit-availability.repository": {
        getUnavailableUnitIds: async () => unavailable,
      },
    },
  );
  fixtures.units = [
    ...["available", "occupied-stale-status", "open-claim", "under-review"].map(
      (id) => ({
        id,
        status: "vacant",
        deleted_at: null,
        "properties.landlord_id": "owner",
        "properties.deleted_at": null,
        "properties.archived_at": null,
        properties: { property_name: "House" },
      }),
    ),
    {
      id: "occupied",
      status: "occupied",
      deleted_at: null,
      "properties.landlord_id": "owner",
    },
  ];
  const options = await getVacantUnitsForLandlord(database(fixtures), "owner");
  assert.deepEqual(
    Array.from(options, (unit) => unit.id),
    ["available"],
  );
  fixtures.units = fixtures.units.filter((unit) => unit.id !== "available");
  assert.equal(
    (await getVacantUnitsForLandlord(database(fixtures), "owner")).length,
    0,
  );
  console.log(
    "PASS: occupied units, open claims, reviews, ended/archived tenancies, owner scope, empty results and database failures",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
