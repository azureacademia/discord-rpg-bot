import "dotenv/config";
import { database } from "./database.js";
import { client, startBot } from "./discord-bot.js";
import { startDashboard } from "./dashboard.js";

async function main() {
  if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
    throw new Error("SESSION_SECRET wajib berisi minimal 32 karakter acak.");
  }
  await startBot();
  startDashboard(client, database);
}

main().catch((error) => {
  console.error("Aplikasi gagal dimulai:", error);
  process.exitCode = 1;
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    client.destroy();
    database.close();
    process.exit(0);
  });
}
