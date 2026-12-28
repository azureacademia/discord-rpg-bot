import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Client,
  ContainerBuilder,
  Events,
  GatewayIntentBits,
  MessageFlags,
  PermissionFlagsBits,
  TextDisplayBuilder,
} from "discord.js";
import {
  awardMessageXp,
  buyShopItem,
  claimDaily,
  completeDailyQuestObjective,
  getDailyQuestStatus,
  getGuildConfig,
  getLeaderboard,
  getMemberStats,
  recordModerationCase,
  runAdventure,
} from "./database.js";
import { testAiProviders } from "./ai.js";
import { adventureReward, levelForXp, randomInt, xpForNextLevel } from "./rpg.js";
import { commands } from "./commands.js";

const recentMessages = new Map();

export const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

function panel(content) {
  return new ContainerBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent(content));
}

async function respond(interaction, content, ephemeral = false, components = []) {
  const flags = MessageFlags.IsComponentsV2 | (ephemeral ? MessageFlags.Ephemeral : 0);
  const payload = { components: [panel(content), ...components], flags, allowedMentions: { parse: [] } };
  if (interaction.deferred || interaction.replied) {
    return interaction.editReply({ components: payload.components, allowedMentions: payload.allowedMentions });
  }
  return interaction.reply(payload);
}

function dashboardActionRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setLabel("Buka Dashboard")
      .setStyle(ButtonStyle.Link)
      .setURL(process.env.BASE_URL || "http://localhost:3000"),
  );
}

function formatTime(timestamp) {
  return `<t:${Math.ceil(timestamp / 1000)}:R>`;
}

function replaceTemplate(template, replacements) {
  return template.replace(/\{(user|server|memberCount|level)\}/g, (match, key) => replacements[key] ?? match);
}

async function logModeration(guild, config, target, moderator, action, reason) {
  recordModerationCase(guild.id, target.id, moderator.id, action, reason);
  if (!config.moderation.logChannelId) return;
  const channel = guild.channels.cache.get(config.moderation.logChannelId);
  if (!channel?.isTextBased()) return;
  await channel.send({
    components: [panel(`## Catatan Moderasi\n**Aksi:** ${action}\n**Anggota:** <@${target.id}>\n**Moderator:** <@${moderator.id}>\n**Alasan:** ${reason}`)],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { parse: [] },
  });
}

client.once(Events.ClientReady, async (readyClient) => {
  console.log(`Bot siap sebagai ${readyClient.user.tag}`);
  try {
    await readyClient.application.commands.set(commands);
    console.log(`${commands.length} slash command berhasil disinkronkan.`);
  } catch (error) {
    console.error("Gagal mendaftarkan slash command:", error);
  }
});

client.on(Events.GuildMemberAdd, async (member) => {
  try {
    const config = getGuildConfig(member.guild.id);
    if (!config.welcome.enabled || !config.welcome.channelId) return;
    const channel = member.guild.channels.cache.get(config.welcome.channelId);
    if (!channel?.isTextBased()) return;
    const content = replaceTemplate(config.welcome.message, {
      user: `<@${member.id}>`,
      server: member.guild.name,
      memberCount: member.guild.memberCount,
    });
    await channel.send({
      components: [panel(content)],
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { users: [member.id] },
    });
  } catch (error) {
    console.error(`Gagal mengirim pesan selamat datang di ${member.guild.id}:`, error);
  }
});

client.on(Events.GuildMemberRemove, async (member) => {
  try {
    const config = getGuildConfig(member.guild.id);
    if (!config.goodbye.enabled || !config.goodbye.channelId) return;
    const channel = member.guild.channels.cache.get(config.goodbye.channelId);
    if (!channel?.isTextBased()) return;
    const content = replaceTemplate(config.goodbye.message, {
      user: member.user.username,
      server: member.guild.name,
      memberCount: member.guild.memberCount,
    });
    await channel.send({
      components: [panel(content)],
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { parse: [] },
    });
  } catch (error) {
    console.error(`Gagal mengirim pesan perpisahan di ${member.guild.id}:`, error);
  }
});

client.on(Events.MessageCreate, async (message) => {
  if (!message.guild || message.author.bot) return;
  try {
    const config = getGuildConfig(message.guild.id);
    if (config.moderation.enabled) {
      const isModerator = message.member?.permissions.has(PermissionFlagsBits.ManageMessages);
      const now = Date.now();
      const key = `${message.guild.id}:${message.author.id}`;
      const times = (recentMessages.get(key) || []).filter((time) => now - time < 8000);
      times.push(now);
      recentMessages.set(key, times);
      if (recentMessages.size > 5000 && Math.random() < 0.05) {
        for (const [messageKey, timestamps] of recentMessages) {
          if (!timestamps.length || now - timestamps.at(-1) >= 8000) recentMessages.delete(messageKey);
        }
      }
      const spam = config.moderation.antiSpam && times.length >= 6;
      const invite = config.moderation.antiInvite && /(?:discord\.gg\/|discord(?:app)?\.com\/invite\/)/i.test(message.content);
      const link = config.moderation.antiLink && /https?:\/\/\S+/i.test(message.content);
      if (!isModerator && (spam || invite || link)) {
        try {
          await message.delete();
        } catch (error) {
          if (error.code === 10008) return;
          if (error.code === 50013) {
            console.error(`Bot tidak dapat menghapus pesan yang melanggar di ${message.guild.id}:`, error);
            return;
          }
          throw error;
        }
        const reason = spam ? "Spam automatik" : invite ? "Tautan undangan Discord" : "Tautan tidak diizinkan";
        await logModeration(message.guild, config, message.author, client.user, "AutoMod", reason);
        return;
      }
    }

    if (!config.leveling.enabled || !config.rpg.enabled) return;
    const amount = randomInt(config.leveling.xpMin, config.leveling.xpMax);
    const result = awardMessageXp(message.guild.id, message.author.id, config, Date.now(), amount);
    if (result) {
      const quest = completeDailyQuestObjective(message.guild.id, message.author.id, "chat", config);
      if (quest.completed) {
        await message.channel.send({
          components: [panel(`## 🎯 Quest Harian Selesai\n**Quest:** Aktif di chat\n**Hadiah:** +${config.rpg.questCreditReward.toLocaleString("id-ID")} Credits · +${config.rpg.questPointReward.toLocaleString("id-ID")} Activity Points${quest.bonus ? `\n\n🎁 **Bonus lengkap:** +${config.rpg.questBonusCreditReward.toLocaleString("id-ID")} Credits · +${config.rpg.questBonusPointReward.toLocaleString("id-ID")} Activity Points` : ""}`)],
          flags: MessageFlags.IsComponentsV2,
          allowedMentions: { parse: [] },
        });
      }
    }
    if (result && result.level > result.previousLevel) {
      const content = replaceTemplate(config.leveling.levelUpMessage, {
        user: `<@${message.author.id}>`,
        level: result.level,
      });
      await message.channel.send({
        components: [panel(content)],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { users: [message.author.id] },
      });
    }
  } catch (error) {
    console.error(`Gagal memproses pesan di guild ${message.guild.id}:`, error);
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand() || !interaction.guild) return;
  try {
    const config = getGuildConfig(interaction.guild.id);
    const userId = interaction.user.id;
    if (["profile", "daily", "quest", "adventure", "leaderboard", "shop", "buy", "inventory"].includes(interaction.commandName) && !config.rpg.enabled) {
      return respond(interaction, "Sistem RPG sedang dinonaktifkan di dashboard.", true);
    }

    switch (interaction.commandName) {
      case "profile": {
        const stats = getMemberStats(interaction.guild.id, userId);
        const level = levelForXp(stats.xp);
        return respond(interaction, [
          `## Profil Petualang — ${interaction.user.username}`,
          `**Level:** ${level} · **XP:** ${stats.xp} / ${xpForNextLevel(level)}`,
          `**Credits:** ${stats.coins.toLocaleString("id-ID")}`,
          `**Activity Points:** ${stats.activity_points.toLocaleString("id-ID")} AP`,
          `**Item:** ${Object.keys(JSON.parse(stats.inventory_json)).length}`,
        ].join("\n"));
      }
      case "quest": {
        const status = getDailyQuestStatus(interaction.guild.id, userId);
        const mark = (done) => done ? "✅" : "▫️";
        return respond(interaction, [
          `## Daily Quest — ${interaction.user.username}`,
          `📅 Tanggal: **${status.day} WIB**`,
          `⚡ Skor: **${status.completedCount}/3 quest**`,
          "",
          `${mark(status.progress.chat)} **Aktif di chat** — kirim pesan yang mendapatkan XP`,
          `${mark(status.progress.daily)} **Klaim hadiah harian** — gunakan \`/daily\``,
          `${mark(status.progress.adventure)} **Jelajahi dunia** — selesaikan \`/adventure\``,
          "",
          `🎁 Tiap quest: **+${config.rpg.questCreditReward.toLocaleString("id-ID")} Credits** · **+${config.rpg.questPointReward.toLocaleString("id-ID")} AP**`,
          `🏆 Bonus 3/3: **+${config.rpg.questBonusCreditReward.toLocaleString("id-ID")} Credits** · **+${config.rpg.questBonusPointReward.toLocaleString("id-ID")} AP**`,
          "",
          `💳 Saldo: **${status.credits.toLocaleString("id-ID")} Credits** · **${status.activityPoints.toLocaleString("id-ID")} AP**`,
        ].join("\n"));
      }
      case "daily": {
        const result = claimDaily(interaction.guild.id, userId, config);
        if (!result.claimed) return respond(interaction, `Hadiah harian sudah diklaim. Coba lagi ${formatTime(result.nextClaimAt)}.`, true);
        const quest = completeDailyQuestObjective(interaction.guild.id, userId, "daily", config);
        return respond(interaction, `## Hadiah Harian\nKamu mendapat **${config.rpg.dailyCoins.toLocaleString("id-ID")} Credits** dan **${config.rpg.dailyXp} XP**!\nSaldo: **${quest.credits.toLocaleString("id-ID")} Credits** · **${quest.activityPoints.toLocaleString("id-ID")} AP** · Level **${result.level}**${quest.completed ? `\n\n🎯 Quest selesai: **+${config.rpg.questCreditReward.toLocaleString("id-ID")} Credits** · **+${config.rpg.questPointReward.toLocaleString("id-ID")} AP**${quest.bonus ? `\n🎁 Bonus lengkap: **+${config.rpg.questBonusCreditReward.toLocaleString("id-ID")} Credits** · **+${config.rpg.questBonusPointReward.toLocaleString("id-ID")} AP**` : ""}` : ""}`);
      }
      case "adventure": {
        const reward = adventureReward();
        const result = runAdventure(interaction.guild.id, userId, config, Date.now(), reward);
        if (!result.started) return respond(interaction, `Petualangan berikutnya tersedia ${formatTime(result.nextAdventureAt)}.`, true);
        const quest = completeDailyQuestObjective(interaction.guild.id, userId, "adventure", config);
        return respond(interaction, `${result.reward.success ? "## Petualangan Berhasil!" : "## Petualangan Sulit"}\n${result.reward.success ? "Kamu menemukan harta dan pengalaman." : "Kamu tetap mendapat sedikit pengalaman."}\n**+${result.reward.coins} Credits** · **+${result.reward.xp} XP**${quest.completed ? `\n\n🎯 Quest selesai: **+${config.rpg.questCreditReward.toLocaleString("id-ID")} Credits** · **+${config.rpg.questPointReward.toLocaleString("id-ID")} AP**${quest.bonus ? `\n🎁 Bonus lengkap: **+${config.rpg.questBonusCreditReward.toLocaleString("id-ID")} Credits** · **+${config.rpg.questBonusPointReward.toLocaleString("id-ID")} AP**` : ""}` : ""}`);
      }
      case "leaderboard": {
        const rows = getLeaderboard(interaction.guild.id);
        if (!rows.length) return respond(interaction, "Belum ada data petualang. Kirim pesan untuk mulai mendapatkan XP.");
        const list = await Promise.all(rows.map(async (row, index) => {
          const member = await interaction.guild.members.fetch(row.user_id).catch(() => null);
          return `**${index + 1}.** ${member?.displayName || `Petualang ${row.user_id.slice(-4)}`} — level ${levelForXp(row.xp)} · ${row.xp.toLocaleString("id-ID")} XP · ${row.activity_points.toLocaleString("id-ID")} AP`;
        }));
        return respond(interaction, `## Papan Peringkat RPG\n${list.join("\n")}`);
      }
      case "shop": {
        const items = config.shop.items;
        if (!items.length) return respond(interaction, "Toko sedang kosong.");
        return respond(interaction, `## Toko Petualang\n${items.map((item) => `**${item.name}** \`ID: ${item.id}\` — ${item.price.toLocaleString("id-ID")} Credits\n${item.description}`).join("\n\n")}\n\nGunakan \`/buy item_id:<id>\` untuk membeli.`);
      }
      case "inventory": {
        const stats = getMemberStats(interaction.guild.id, userId);
        const inventory = JSON.parse(stats.inventory_json);
        const items = Object.entries(inventory).filter(([, quantity]) => quantity > 0);
        if (!items.length) return respond(interaction, "Tasmu masih kosong. Lihat `/shop` untuk mencari perlengkapan.");
        const lines = items.map(([itemId, quantity]) => {
          const item = config.shop.items.find((entry) => entry.id === itemId);
          return `**${item?.name || itemId}** × ${quantity}`;
        });
        return respond(interaction, `## Inventaris\n${lines.join("\n")}`);
      }
      case "buy": {
        const itemId = interaction.options.getString("item_id", true);
        const item = config.shop.items.find((entry) => entry.id === itemId);
        if (!item) return respond(interaction, "Item tidak ditemukan. Gunakan `/shop` untuk melihat daftar item.", true);
        const result = buyShopItem(interaction.guild.id, userId, item);
        if (!result.purchased) return respond(interaction, `Credits tidak cukup. Saldo kamu: **${result.coins.toLocaleString("id-ID")} Credits**.`, true);
        return respond(interaction, `Kamu membeli **${item.name}** seharga **${item.price.toLocaleString("id-ID")} Credits**. Sisa saldo: **${result.coins.toLocaleString("id-ID")} Credits**.`);
      }
      case "dashboard":
        return respond(interaction, "Atur welcome, leveling, moderasi, RPG, dan toko server melalui dashboard.", false, [dashboardActionRow()]);
      case "aitest": {
        await interaction.deferReply({ flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
        const results = await testAiProviders();
        const lines = results.map((result) => {
          if (!result.configured) return `▫️ **${result.name}:** belum dikonfigurasi.`;
          const keyInfo = ` · ${result.keyCount} key`;
          return result.healthy
            ? `✅ **${result.name}:** sehat · model \`${result.model}\`${keyInfo}`
            : `❌ **${result.name}:** ${result.detail} · model \`${result.model}\`${keyInfo}`;
        });
        return respond(interaction, [
          "## Diagnostik AI",
          "Tes ini hanya memeriksa API key dan daftar model; tidak mengirim prompt atau membuat biaya inferensi.",
          "",
          ...lines,
        ].join("\n"), true);
      }
      case "warn": {
        const target = interaction.options.getUser("anggota", true);
        const reason = interaction.options.getString("alasan") || "Tidak ada alasan";
        await logModeration(interaction.guild, config, target, interaction.user, "Peringatan", reason);
        return respond(interaction, `<@${target.id}> menerima peringatan.\n**Alasan:** ${reason}`, true);
      }
      case "timeout": {
        const target = interaction.options.getUser("anggota", true);
        const minutes = interaction.options.getInteger("menit", true);
        const reason = interaction.options.getString("alasan") || "Tidak ada alasan";
        const member = await interaction.guild.members.fetch(target.id);
        await member.timeout(minutes * 60 * 1000, reason);
        await logModeration(interaction.guild, config, target, interaction.user, `Timeout ${minutes} menit`, reason);
        return respond(interaction, `<@${target.id}> di-timeout selama **${minutes} menit**.\n**Alasan:** ${reason}`, true);
      }
      default:
        return respond(interaction, "Perintah tidak dikenal.", true);
    }
  } catch (error) {
    console.error(`Gagal menjalankan /${interaction.commandName}:`, error);
    const message = error.code === 50013
      ? "Bot tidak memiliki izin Discord yang diperlukan untuk aksi ini."
      : "Perintah gagal diproses. Periksa izin bot dan coba lagi.";
    if (interaction.deferred || interaction.replied) {
      await interaction.followUp({ components: [panel(message)], flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral }).catch(console.error);
    } else {
      await respond(interaction, message, true).catch(console.error);
    }
  }
});

export async function startBot() {
  if (!process.env.DISCORD_TOKEN) throw new Error("DISCORD_TOKEN wajib diatur.");
  await client.login(process.env.DISCORD_TOKEN);
  return client;
}
