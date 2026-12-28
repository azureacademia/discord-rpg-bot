import test from "node:test";
import assert from "node:assert/strict";
import { defaultGuildConfig, validateGuildConfig } from "../src/config.js";

test("default configuration is valid and copied for each guild", () => {
  const first = validateGuildConfig(defaultGuildConfig);
  first.shop.items[0].name = "Changed";
  const second = validateGuildConfig(defaultGuildConfig);
  assert.equal(second.shop.items[0].name, "Ramuan HP");
  assert.equal(second.goodbye.enabled, false);
});

test("rejects inconsistent XP ranges and malformed channel IDs", () => {
  assert.throws(() => validateGuildConfig({
    ...structuredClone(defaultGuildConfig),
    leveling: { ...defaultGuildConfig.leveling, xpMin: 30, xpMax: 20 },
  }), /minimum tidak boleh melebihi/);
  assert.throws(() => validateGuildConfig({
    ...structuredClone(defaultGuildConfig),
    welcome: { ...defaultGuildConfig.welcome, channelId: "not-a-channel" },
  }), /ID channel Discord/);
});

test("rejects duplicate shop item IDs", () => {
  const config = structuredClone(defaultGuildConfig);
  config.shop.items.push({ ...config.shop.items[0] });
  assert.throws(() => validateGuildConfig(config), /ID unik/);
});

test("validates configurable daily quest rewards", () => {
  const config = structuredClone(defaultGuildConfig);
  config.rpg.questPointReward = -1;
  assert.throws(() => validateGuildConfig(config), /questPointReward/);
});
