import assert from "node:assert/strict";
import {
  getRentDueWindowDays,
  isDueWithinDays,
  isUpcomingDueBeyondSoonWindow,
} from "./rent-status-labels";

const today = new Date(2026, 10, 24);

assert.equal(getRentDueWindowDays(undefined), 30);
assert.equal(getRentDueWindowDays("60"), 60);
assert.equal(getRentDueWindowDays("90"), 90);
assert.equal(getRentDueWindowDays("45"), 30);

assert.equal(isDueWithinDays("2026-12-24", 30, today), true);
assert.equal(isDueWithinDays("2026-12-25", 30, today), false);
assert.equal(
  isUpcomingDueBeyondSoonWindow("2026-12-24", 90, today),
  false,
);
assert.equal(
  isUpcomingDueBeyondSoonWindow("2026-12-25", 60, today),
  true,
);
assert.equal(
  isUpcomingDueBeyondSoonWindow("2027-01-23", 60, today),
  true,
);
assert.equal(
  isUpcomingDueBeyondSoonWindow("2027-01-31", 60, today),
  false,
);
assert.equal(
  isUpcomingDueBeyondSoonWindow("2027-01-31", 90, today),
  true,
);
