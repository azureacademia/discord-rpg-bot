export const defaultGuildConfig = Object.freeze({
  welcome: {
    enabled: false,
    channelId: "",
    message: "Selamat datang {user} di **{server}**! Kamu anggota ke-{memberCount}.",
  },
  goodbye: {
    enabled: false,
    channelId: "",
    message: "{user} telah meninggalkan **{server}**.",
  },
  leveling: {
    enabled: true,
    xpMin: 15,
    xpMax: 25,
    cooldownSeconds: 60,
    levelUpMessage: "GG {user}! Kamu naik ke level **{level}**.",
  },
  rpg: {
    enabled: true,
    dailyCoins: 100,
    dailyXp: 25,
    adventureCooldownSeconds: 3600,
    questCreditReward: 15000,
    questPointReward: 2500,
    questBonusCreditReward: 100000,
    questBonusPointReward: 15000,
  },
  moderation: {
    enabled: true,
    logChannelId: "",
    antiSpam: false,
    antiLink: false,
    antiInvite: true,
  },
  shop: {
    items: [
      { id: "health-potion", name: "Ramuan HP", description: "Memulihkan semangat petualang.", price: 75 },
      { id: "lucky-charm", name: "Jimat Keberuntungan", description: "Trofi untuk petualang tangguh.", price: 250 },
    ],
  },
});

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isChannelId = (value) => value === "" || /^\d{17,20}$/.test(value);

export function validateGuildConfig(input) {
  if (!isObject(input)) throw new TypeError("Konfigurasi harus berupa objek.");

  const config = structuredClone(defaultGuildConfig);
  for (const section of Object.keys(config)) {
    if (input[section] === undefined) continue;
    if (!isObject(input[section])) throw new TypeError(`Bagian ${section} harus berupa objek.`);
    config[section] = { ...config[section], ...input[section] };
  }

  const boolFields = [
    ["welcome", "enabled"], ["goodbye", "enabled"], ["leveling", "enabled"], ["rpg", "enabled"],
    ["moderation", "enabled"], ["moderation", "antiSpam"],
    ["moderation", "antiLink"], ["moderation", "antiInvite"],
  ];
  for (const [section, field] of boolFields) {
    if (typeof config[section][field] !== "boolean") throw new TypeError(`${section}.${field} harus boolean.`);
  }

  const numberFields = [
    ["leveling", "xpMin", 1, 500], ["leveling", "xpMax", 1, 500],
    ["leveling", "cooldownSeconds", 0, 3600], ["rpg", "dailyCoins", 0, 1000000],
    ["rpg", "dailyXp", 0, 1000000], ["rpg", "adventureCooldownSeconds", 0, 86400],
    ["rpg", "questCreditReward", 0, 100000000], ["rpg", "questPointReward", 0, 100000000],
    ["rpg", "questBonusCreditReward", 0, 100000000], ["rpg", "questBonusPointReward", 0, 100000000],
  ];
  for (const [section, field, min, max] of numberFields) {
    const value = config[section][field];
    if (!Number.isInteger(value) || value < min || value > max) {
      throw new RangeError(`${section}.${field} harus bilangan bulat ${min}-${max}.`);
    }
  }
  if (config.leveling.xpMin > config.leveling.xpMax) {
    throw new RangeError("XP minimum tidak boleh melebihi XP maksimum.");
  }

  for (const [section, field] of [
    ["welcome", "channelId"], ["goodbye", "channelId"], ["moderation", "logChannelId"],
  ]) {
    if (!isChannelId(config[section][field])) throw new TypeError(`${section}.${field} bukan ID channel Discord yang valid.`);
  }
  for (const [section, field, limit] of [
    ["welcome", "message", 1000], ["goodbye", "message", 1000], ["leveling", "levelUpMessage", 1000],
  ]) {
    const value = config[section][field];
    if (typeof value !== "string" || value.length > limit) throw new RangeError(`${section}.${field} maksimal ${limit} karakter.`);
  }

  const items = config.shop.items;
  if (!Array.isArray(items) || items.length > 50) throw new RangeError("Toko maksimal memiliki 50 item.");
  const itemIds = new Set();
  config.shop.items = items.map((item) => {
    if (!isObject(item) || !/^[a-z0-9-]{1,32}$/.test(item.id) || itemIds.has(item.id)) {
      throw new TypeError("Setiap item toko membutuhkan ID unik (huruf kecil, angka, tanda hubung; maksimal 32 karakter).");
    }
    if (typeof item.name !== "string" || !item.name.trim() || item.name.length > 80) {
      throw new RangeError("Nama item harus berisi 1-80 karakter.");
    }
    if (typeof item.description !== "string" || item.description.length > 200) {
      throw new RangeError("Deskripsi item maksimal 200 karakter.");
    }
    if (!Number.isSafeInteger(item.price) || item.price < 0 || item.price > 100000000) {
      throw new RangeError("Harga item harus bilangan bulat 0-100000000.");
    }
    itemIds.add(item.id);
    return { id: item.id, name: item.name.trim(), description: item.description, price: item.price };
  });
  const shopMessageLength = config.shop.items.reduce(
    (length, item) => length + item.name.length + item.id.length + item.description.length + 48,
    70,
  );
  if (shopMessageLength > 3800) throw new RangeError("Gabungan nama dan deskripsi toko terlalu panjang untuk pesan Discord.");
  return config;
}
