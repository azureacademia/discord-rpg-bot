import test from "node:test";
import assert from "node:assert/strict";
import { adventureReward, levelForXp, randomInt, xpForNextLevel } from "../src/rpg.js";

test("level thresholds are consistent with XP progress", () => {
  assert.equal(levelForXp(0), 0);
  assert.equal(levelForXp(99), 0);
  assert.equal(levelForXp(100), 1);
  assert.equal(levelForXp(400), 2);
  assert.equal(xpForNextLevel(2), 900);
});

test("random rewards include both ends of the requested range", () => {
  assert.equal(randomInt(3, 8, () => 0), 3);
  assert.equal(randomInt(3, 8, () => 0.999999), 8);
  assert.deepEqual(adventureReward(() => 0), { success: true, coins: 20, xp: 15 });
});
