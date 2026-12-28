import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { buyShopItem, claimDaily, completeDailyQuestObjective, getDailyQuestStatus, getMemberStats } from "../src/database.js";
import { defaultGuildConfig } from "../src/config.js";

test("daily reward resets at midnight WIB and shop purchases update inventory atomically", () => {
  const guildId = randomUUID();
  const userId = randomUUID();
  const now = Date.parse("2026-12-16T14:00:00.000Z");
  const firstClaim = claimDaily(guildId, userId, defaultGuildConfig, now);
  assert.equal(firstClaim.claimed, true);
  assert.equal(firstClaim.coins, defaultGuildConfig.rpg.dailyCoins);

  const tooSoon = claimDaily(guildId, userId, defaultGuildConfig, now + 60 * 60 * 1000);
  assert.equal(tooSoon.claimed, false);
  assert.equal(tooSoon.nextClaimAt, Date.parse("2026-12-16T17:00:00.000Z"));
  const nextDayClaim = claimDaily(guildId, userId, defaultGuildConfig, tooSoon.nextClaimAt);
  assert.equal(nextDayClaim.claimed, true);
  assert.equal(nextDayClaim.coins, defaultGuildConfig.rpg.dailyCoins * 2);

  const purchase = buyShopItem(guildId, userId, defaultGuildConfig.shop.items[0]);
  assert.equal(purchase.purchased, true);
  const stats = getMemberStats(guildId, userId);
  assert.equal(stats.coins, defaultGuildConfig.rpg.dailyCoins * 2 - defaultGuildConfig.shop.items[0].price);
  assert.equal(JSON.parse(stats.inventory_json)["health-potion"], 1);
});

test("daily RPG quests award Credits and Activity Points once, with a completion bonus", () => {
  const guildId = randomUUID();
  const userId = randomUUID();
  const beforeMidnightWib = Date.parse("2026-12-16T16:59:59.000Z");

  const first = completeDailyQuestObjective(guildId, userId, "chat", defaultGuildConfig, beforeMidnightWib);
  assert.equal(first.completed, true);
  assert.equal(first.credits, defaultGuildConfig.rpg.questCreditReward);
  assert.equal(first.activityPoints, defaultGuildConfig.rpg.questPointReward);

  const duplicate = completeDailyQuestObjective(guildId, userId, "chat", defaultGuildConfig, beforeMidnightWib);
  assert.equal(duplicate.completed, false);
  assert.equal(duplicate.credits, first.credits);

  completeDailyQuestObjective(guildId, userId, "daily", defaultGuildConfig, beforeMidnightWib);
  const finalQuest = completeDailyQuestObjective(guildId, userId, "adventure", defaultGuildConfig, beforeMidnightWib);
  assert.equal(finalQuest.bonus, true);
  assert.equal(finalQuest.completedCount, 3);
  assert.equal(finalQuest.credits, 145000);
  assert.equal(finalQuest.activityPoints, 22500);
  assert.equal(getMemberStats(guildId, userId).coins, finalQuest.credits);

  const nextDay = getDailyQuestStatus(guildId, userId, Date.parse("2026-12-16T17:00:00.000Z"));
  assert.equal(nextDay.day, "2026-12-17");
  assert.equal(nextDay.completedCount, 0);
  assert.equal(nextDay.credits, finalQuest.credits);
  assert.equal(nextDay.activityPoints, finalQuest.activityPoints);
});
