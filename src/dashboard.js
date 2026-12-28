import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { aiProviderSummary, generateAiResponse } from "./ai.js";
import { getGuildConfig, saveGuildConfig } from "./database.js";

const here = dirname(fileURLToPath(import.meta.url));
const publicDirectory = resolve(here, "../public");
const app = express();
const baseUrl = process.env.BASE_URL || "http://localhost:3000";
const redirectUri = process.env.DISCORD_REDIRECT_URI || `${baseUrl}/auth/callback`;
const clientId = process.env.DISCORD_CLIENT_ID;
const clientSecret = process.env.DISCORD_CLIENT_SECRET;
const encryptionKey = createHash("sha256").update(process.env.SESSION_SECRET || "").digest();
const cookieName = "rpg_session";
const loginState = new Map();

app.disable("x-powered-by");
app.use(express.json({ limit: "32kb" }));
app.use((request, response, next) => {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader("X-Frame-Options", "DENY");
  response.setHeader("Content-Security-Policy", "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' https://cdn.discordapp.com; connect-src 'self'; base-uri 'self'; form-action 'self'");
  next();
});

function readCookie(request, name) {
  const cookie = request.headers.cookie?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  return cookie ? decodeURIComponent(cookie.slice(name.length + 1)) : null;
}

function sealSession(session) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey, iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(session)), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString("base64url");
}

function openSession(token) {
  if (!token) return null;
  try {
    const data = Buffer.from(token, "base64url");
    if (data.length < 29) return null;
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey, data.subarray(0, 12));
    decipher.setAuthTag(data.subarray(12, 28));
    return JSON.parse(Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString());
  } catch {
    return null;
  }
}

function requestSession(request) {
  return openSession(readCookie(request, cookieName));
}

function requireSession(request, response, next) {
  const session = requestSession(request);
  if (!session || session.expiresAt <= Date.now()) {
    response.clearCookie(cookieName, { path: "/" });
    return response.status(401).json({ error: "Silakan masuk dengan Discord terlebih dahulu." });
  }
  request.session = session;
  next();
}

function requireCsrf(request, response, next) {
  const provided = request.get("X-CSRF-Token") || "";
  const expected = request.session.csrfToken || "";
  const actual = Buffer.from(provided);
  const known = Buffer.from(expected);
  if (actual.length !== known.length || !timingSafeEqual(actual, known)) {
    return response.status(403).json({ error: "Token keamanan tidak valid. Muat ulang dashboard." });
  }
  next();
}

async function discordRequest(path, accessToken) {
  const response = await fetch(`https://discord.com/api/v10${path}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) throw new Error(`Discord API merespons ${response.status}.`);
  return response.json();
}

function availableGuilds(session, client) {
  const manageGuild = 1n << 5n;
  const administrator = 1n << 3n;
  return (session.guilds || [])
    .filter((guild) => {
      const permissions = BigInt(guild.permissions);
      return Boolean(permissions & manageGuild || permissions & administrator) && client.guilds.cache.has(guild.id);
    })
    .map((guild) => ({ id: guild.id, name: guild.name, icon: guild.icon }));
}

function assertGuildAccess(request, guildId, client) {
  if (!availableGuilds(request.session, client).some((guild) => guild.id === guildId)) {
    const error = new Error("Akses ke server ini tidak diizinkan.");
    error.status = 403;
    throw error;
  }
}

app.get("/auth/login", (_request, response) => {
  if (!clientId || !clientSecret || !process.env.SESSION_SECRET) {
    return response.status(503).send("Login dashboard belum dikonfigurasi. Isi DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET, dan SESSION_SECRET.");
  }
  if (loginState.size >= 10000) return response.status(429).send("Terlalu banyak sesi login baru. Coba lagi beberapa saat.");
  const state = randomBytes(24).toString("base64url");
  loginState.set(state, Date.now() + 10 * 60 * 1000);
  for (const [key, expiry] of loginState) if (expiry < Date.now()) loginState.delete(key);
  response.cookie("oauth_state", state, { httpOnly: true, sameSite: "lax", secure: baseUrl.startsWith("https://"), maxAge: 10 * 60 * 1000, path: "/" });
  const query = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "identify guilds",
  });
  response.redirect(`https://discord.com/oauth2/authorize?${query}`);
});

app.get("/auth/callback", async (request, response, next) => {
  try {
    const state = request.query.state;
    const cookieState = readCookie(request, "oauth_state");
    response.clearCookie("oauth_state", { path: "/" });
    if (typeof state !== "string" || !cookieState || state !== cookieState || !loginState.has(state)) {
      return response.status(400).send("Sesi login tidak valid atau sudah kedaluwarsa.");
    }
    loginState.delete(state);
    const form = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "authorization_code",
      code: String(request.query.code || ""),
      redirect_uri: redirectUri,
    });
    const tokenResponse = await fetch("https://discord.com/api/v10/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form,
    });
    if (!tokenResponse.ok) return response.status(401).send("Discord tidak dapat memverifikasi login ini.");
    const tokenData = await tokenResponse.json();
    const [user, guilds] = await Promise.all([
      discordRequest("/users/@me", tokenData.access_token),
      discordRequest("/users/@me/guilds", tokenData.access_token),
    ]);
    const session = {
      user: { id: user.id, username: user.username, avatar: user.avatar },
      guilds: guilds.map(({ id, name, icon, permissions }) => ({ id, name, icon, permissions })),
      csrfToken: randomBytes(24).toString("base64url"),
      expiresAt: Date.now() + Math.min(tokenData.expires_in * 1000, 6 * 60 * 60 * 1000),
    };
    response.cookie(cookieName, sealSession(session), { httpOnly: true, sameSite: "lax", secure: baseUrl.startsWith("https://"), maxAge: session.expiresAt - Date.now(), path: "/" });
    response.redirect("/");
  } catch (error) {
    next(error);
  }
});

app.post("/auth/logout", requireSession, requireCsrf, (_request, response) => {
  response.clearCookie(cookieName, { path: "/" });
  response.status(204).end();
});

app.get("/api/session", (request, response) => {
  const session = requestSession(request);
  if (!session || session.expiresAt <= Date.now()) return response.json({ authenticated: false });
  response.json({
    authenticated: true,
    user: session.user,
    csrfToken: session.csrfToken,
  });
});

app.get("/api/guilds", requireSession, (request, response) => {
  response.json(availableGuilds(request.session, request.app.locals.client));
});

app.get("/api/guilds/:guildId/config", requireSession, (request, response, next) => {
  try {
    assertGuildAccess(request, request.params.guildId, request.app.locals.client);
    response.json(getGuildConfig(request.params.guildId));
  } catch (error) {
    next(error);
  }
});

app.put("/api/guilds/:guildId/config", requireSession, requireCsrf, (request, response, next) => {
  try {
    assertGuildAccess(request, request.params.guildId, request.app.locals.client);
    response.json(saveGuildConfig(request.params.guildId, request.body));
  } catch (error) {
    next(error);
  }
});

app.get("/api/guilds/:guildId/channels", requireSession, (request, response, next) => {
  try {
    assertGuildAccess(request, request.params.guildId, request.app.locals.client);
    const guild = request.app.locals.client.guilds.cache.get(request.params.guildId);
    response.json(guild.channels.cache
      .filter((channel) => channel.type === 0 || channel.type === 5)
      .map((channel) => ({ id: channel.id, name: channel.name }))
      .sort((a, b) => a.name.localeCompare(b.name)));
  } catch (error) {
    next(error);
  }
});

app.get("/api/guilds/:guildId/stats", requireSession, (request, response, next) => {
  try {
    assertGuildAccess(request, request.params.guildId, request.app.locals.client);
    const guildId = request.params.guildId;
    const { database } = request.app.locals;
    const members = database.prepare("SELECT COUNT(*) AS count FROM member_stats WHERE guild_id = ?").get(guildId).count;
    const totalXp = database.prepare("SELECT COALESCE(SUM(xp), 0) AS total FROM member_stats WHERE guild_id = ?").get(guildId).total;
    const totalCredits = database.prepare("SELECT COALESCE(SUM(coins), 0) AS total FROM member_stats WHERE guild_id = ?").get(guildId).total;
    const totalActivityPoints = database.prepare("SELECT COALESCE(SUM(activity_points), 0) AS total FROM member_stats WHERE guild_id = ?").get(guildId).total;
    const cases = database.prepare("SELECT COUNT(*) AS count FROM moderation_cases WHERE guild_id = ?").get(guildId).count;
    response.json({ trackedMembers: members, totalXp, totalCredits, totalActivityPoints, moderationCases: cases });
  } catch (error) {
    next(error);
  }
});

app.post("/api/assistant", requireSession, requireCsrf, async (request, response, next) => {
  const prompt = request.body?.prompt;
  if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 600) {
    return response.status(400).json({ error: "Pesan harus berisi 1-600 karakter." });
  }
  if (!aiProviderSummary().some((provider) => provider.configured)) return response.json({ demo: true });
  try {
    response.json(await generateAiResponse(prompt.trim()));
  } catch (error) {
    next(error);
  }
});

app.use(express.static(publicDirectory, { index: "index.html", maxAge: "1h" }));
app.get("/", async (_request, response, next) => {
  try {
    response.type("html").send(await readFile(resolve(publicDirectory, "index.html"), "utf8"));
  } catch (error) {
    next(error);
  }
});

app.use((error, _request, response, _next) => {
  console.error("Dashboard error:", error);
  const clientError = error.status && error.status < 500 || error instanceof TypeError || error instanceof RangeError;
  response.status(error.status || (clientError ? 400 : 500)).json({
    error: clientError ? error.message : "Terjadi kesalahan pada dashboard.",
  });
});

export function startDashboard(client, database, port = Number(process.env.PORT) || 3000) {
  app.locals.client = client;
  app.locals.database = database;
  const server = app.listen(port, () => console.log(`Dashboard aktif di ${baseUrl}`));
  return server;
}
