import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { defaultGuildConfig, validateGuildConfig } from "./config.js";
import { levelForXp } from "./rpg.js";

const databasePath = resolve(process.env.DATABASE_PATH || "./data/bot.sqlite");
mkdirSync(dirname(databasePath), { recursive: true });
export const database = new DatabaseSync(databasePath);

database.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS guild_config (
    guild_id TEXT PRIMARY KEY,
    config_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS member_stats (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    xp INTEGER NOT NULL DEFAULT 0,
    coins INTEGER NOT NULL DEFAULT 0,
    last_message_at INTEGER NOT NULL DEFAULT 0,
    last_daily_at INTEGER NOT NULL DEFAULT 0,
    last_adventure_at INTEGER NOT NULL DEFAULT 0,
    inventory_json TEXT NOT NULL DEFAULT '{}',
    PRIMARY KEY (guild_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS moderation_cases (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    moderator_id TEXT NOT NULL,
    action TEXT NOT NULL,
    reason TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
`);

const defaultJson = JSON.stringify(defaultGuildConfig);
const selectConfig = database.prepare("SELECT config_json FROM guild_config WHERE guild_id = ?");
const insertConfig = database.prepare("INSERT OR IGNORE INTO guild_config (guild_id, config_json, updated_at) VALUES (?, ?, ?)");
const updateConfig = database.prepare("INSERT INTO guild_config (guild_id, config_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(guild_id) DO UPDATE SET config_json = excluded.config_json, updated_at = excluded.updated_at");

export function getGuildConfig(guildId) {
  insertConfig.run(guildId, defaultJson, Date.now());
  const row = selectConfig.get(guildId);
  return validateGuildConfig(JSON.parse(row.config_json));
}

export function saveGuildConfig(guildId, input) {
  const config = validateGuildConfig(input);
  updateConfig.run(guildId, JSON.stringify(config), Date.now());
  return config;
}

function ensureMember(guildId, userId) {
  database.prepare("INSERT OR IGNORE INTO member_stats (guild_id, user_id) VALUES (?, ?)").run(guildId, userId);
}

export function getMemberStats(guildId, userId) {
  ensureMember(guildId, userId);
  return database.prepare("SELECT * FROM member_stats WHERE guild_id = ? AND user_id = ?").get(guildId, userId);
}

export function awardMessageXp(guildId, userId, config, now, amount) {
  ensureMember(guildId, userId);
  const stats = getMemberStats(guildId, userId);
  if (now - stats.last_message_at < config.leveling.cooldownSeconds * 1000) return null;
  const previousLevel = levelForXp(stats.xp);
  const xp = stats.xp + amount;
  database.prepare("UPDATE member_stats SET xp = ?, last_message_at = ? WHERE guild_id = ? AND user_id = ?")
    .run(xp, now, guildId, userId);
  return { xp, level: levelForXp(xp), previousLevel };
}

export function claimDaily(guildId, userId, config, now = Date.now()) {
  ensureMember(guildId, userId);
  const stats = getMemberStats(guildId, userId);
  const nextClaimAt = stats.last_daily_at + 24 * 60 * 60 * 1000;
  if (now < nextClaimAt) return { claimed: false, nextClaimAt };
  const xp = stats.xp + config.rpg.dailyXp;
  const coins = stats.coins + config.rpg.dailyCoins;
  database.prepare("UPDATE member_stats SET xp = ?, coins = ?, last_daily_at = ? WHERE guild_id = ? AND user_id = ?")
    .run(xp, coins, now, guildId, userId);
  return { claimed: true, xp, coins, level: levelForXp(xp) };
}

export function runAdventure(guildId, userId, config, now, reward) {
  ensureMember(guildId, userId);
  const stats = getMemberStats(guildId, userId);
  const nextAdventureAt = stats.last_adventure_at + config.rpg.adventureCooldownSeconds * 1000;
  if (now < nextAdventureAt) return { started: false, nextAdventureAt };
  const xp = stats.xp + reward.xp;
  const coins = stats.coins + reward.coins;
  database.prepare("UPDATE member_stats SET xp = ?, coins = ?, last_adventure_at = ? WHERE guild_id = ? AND user_id = ?")
    .run(xp, coins, now, guildId, userId);
  return { started: true, xp, coins, level: levelForXp(xp), reward };
}

export function getLeaderboard(guildId, limit = 10) {
  return database.prepare("SELECT user_id, xp, coins FROM member_stats WHERE guild_id = ? ORDER BY xp DESC, coins DESC LIMIT ?")
    .all(guildId, limit);
}

export function buyShopItem(guildId, userId, item, quantity = 1) {
  ensureMember(guildId, userId);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) throw new RangeError("Jumlah pembelian tidak valid.");
  database.exec("BEGIN IMMEDIATE");
  try {
    const stats = getMemberStats(guildId, userId);
    const totalPrice = item.price * quantity;
    if (!Number.isSafeInteger(totalPrice) || stats.coins < totalPrice) {
      database.exec("ROLLBACK");
      return { purchased: false, coins: stats.coins };
    }
    const inventory = JSON.parse(stats.inventory_json);
    inventory[item.id] = (inventory[item.id] || 0) + quantity;
    database.prepare("UPDATE member_stats SET coins = ?, inventory_json = ? WHERE guild_id = ? AND user_id = ?")
      .run(stats.coins - totalPrice, JSON.stringify(inventory), guildId, userId);
    database.exec("COMMIT");
    return { purchased: true, coins: stats.coins - totalPrice, quantity };
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

export function recordModerationCase(guildId, userId, moderatorId, action, reason, now = Date.now()) {
  return database.prepare(
    "INSERT INTO moderation_cases (guild_id, user_id, moderator_id, action, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  ).run(guildId, userId, moderatorId, action, reason, now).lastInsertRowid;
}
