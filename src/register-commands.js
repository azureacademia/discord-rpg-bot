import "dotenv/config";
import { REST, Routes } from "discord.js";
import { commands } from "./commands.js";

if (!process.env.DISCORD_TOKEN || !process.env.DISCORD_CLIENT_ID) {
  throw new Error("DISCORD_TOKEN dan DISCORD_CLIENT_ID wajib diatur.");
}

const rest = new REST({ version: "10" }).setToken(process.env.DISCORD_TOKEN);
await rest.put(Routes.applicationCommands(process.env.DISCORD_CLIENT_ID), { body: commands });
console.log(`${commands.length} slash command global berhasil didaftarkan.`);
