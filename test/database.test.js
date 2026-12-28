import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { buyShopItem, claimDaily, getMemberStats } from "../src/database.js";
import { defaultGuildConfig } from "../src/config.js";

test("daily reward enforces cooldown and shop purchases update inventory atomically", () => {
  const guildId = randomUUID();
  const userId = randomUUID();
  const now = 1_700_000_000_000;
  const firstClaim = claimDaily(guildId, userId, defaultGuildConfig, now);
  assert.equal(firstClaim.claimed, true);
  assert.equal(firstClaim.coins, defaultGuildConfig.rpg.dailyCoins);

  const tooSoon = claimDaily(guildId, userId, defaultGuildConfig, now + 86_399_999);
  assert.equal(tooSoon.claimed, false);
  assert.equal(tooSoon.nextClaimAt, now + 86_400_000);

  const purchase = buyShopItem(guildId, userId, defaultGuildConfig.shop.items[0]);
  assert.equal(purchase.purchased, true);
  const stats = getMemberStats(guildId, userId);
  assert.equal(stats.coins, defaultGuildConfig.rpg.dailyCoins - defaultGuildConfig.shop.items[0].price);
  assert.equal(JSON.parse(stats.inventory_json)["health-potion"], 1);
});
