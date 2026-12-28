import { SlashCommandBuilder, PermissionFlagsBits } from "discord.js";

export const commands = [
  new SlashCommandBuilder().setName("profile").setDescription("Lihat profil RPG dan progres level."),
  new SlashCommandBuilder().setName("daily").setDescription("Klaim hadiah harian Credits dan XP."),
  new SlashCommandBuilder().setName("quest").setDescription("Lihat quest harian dan hadiah RPG-mu."),
  new SlashCommandBuilder().setName("adventure").setDescription("Jelajahi dunia untuk mendapatkan hadiah."),
  new SlashCommandBuilder().setName("leaderboard").setDescription("Lihat 10 petualang teratas di server."),
  new SlashCommandBuilder().setName("shop").setDescription("Lihat item yang tersedia di toko server."),
  new SlashCommandBuilder().setName("inventory").setDescription("Lihat item yang kamu miliki."),
  new SlashCommandBuilder()
    .setName("buy")
    .setDescription("Beli item dari toko server.")
    .addStringOption((option) => option.setName("item_id").setDescription("ID item yang ingin dibeli.").setRequired(true)),
  new SlashCommandBuilder()
    .setName("dashboard")
    .setDescription("Buka dashboard konfigurasi server."),
  new SlashCommandBuilder()
    .setName("aitest")
    .setDescription("Tes koneksi dan model AI yang dikonfigurasi.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  new SlashCommandBuilder()
    .setName("warn")
    .setDescription("Beri peringatan kepada anggota.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((option) => option.setName("anggota").setDescription("Anggota yang diberi peringatan.").setRequired(true))
    .addStringOption((option) => option.setName("alasan").setDescription("Alasan peringatan.").setMaxLength(500)),
  new SlashCommandBuilder()
    .setName("timeout")
    .setDescription("Timeout anggota untuk durasi tertentu.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((option) => option.setName("anggota").setDescription("Anggota yang di-timeout.").setRequired(true))
    .addIntegerOption((option) => option.setName("menit").setDescription("Durasi dalam menit (1-40320).").setRequired(true).setMinValue(1).setMaxValue(40320))
    .addStringOption((option) => option.setName("alasan").setDescription("Alasan timeout.").setMaxLength(500)),
].map((command) => command.toJSON());
