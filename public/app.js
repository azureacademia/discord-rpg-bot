const $ = (selector) => document.querySelector(selector);
const state = { session: null, guilds: [], guildId: null, config: null, channels: [] };
const pageTitles = {
  overview: "Ringkasan",
  welcome: "Welcome & goodbye",
  leveling: "Leveling & XP",
  rpg: "RPG & ekonomi",
  shop: "Toko item",
  moderation: "Moderasi & AutoMod",
  quotes: "Quote Studio",
  assistant: "AI companion",
};

const pageFields = {
  welcome: {
    title: "Pesan sambutan",
    description: "Sapa anggota baru secara otomatis saat mereka bergabung.",
    fields: [
      { path: "welcome.enabled", label: "Aktifkan welcome", type: "checkbox" },
      { path: "welcome.channelId", label: "Kanal sambutan", type: "channel" },
      { path: "welcome.message", label: "Template pesan", type: "textarea", hint: "Variabel yang tersedia: {user}, {server}, {memberCount}" },
      { path: "goodbye.enabled", label: "Aktifkan pesan perpisahan", type: "checkbox" },
      { path: "goodbye.channelId", label: "Kanal perpisahan", type: "channel" },
      { path: "goodbye.message", label: "Template pesan perpisahan", type: "textarea", hint: "Variabel yang tersedia: {user}, {server}, {memberCount}" },
    ],
  },
  leveling: {
    title: "Leveling & XP",
    description: "XP diberikan saat anggota aktif berbicara. Cooldown mencegah spam.",
    fields: [
      { path: "leveling.enabled", label: "Aktifkan leveling", type: "checkbox" },
      { path: "leveling.xpMin", label: "XP minimum per pesan", type: "number", min: 1, max: 500 },
      { path: "leveling.xpMax", label: "XP maksimum per pesan", type: "number", min: 1, max: 500 },
      { path: "leveling.cooldownSeconds", label: "Cooldown XP (detik)", type: "number", min: 0, max: 3600 },
      { path: "leveling.levelUpMessage", label: "Pesan naik level", type: "textarea", hint: "Variabel yang tersedia: {user}, {level}" },
    ],
  },
  rpg: {
    title: "Sistem RPG",
    description: "Atur Credits, XP, hadiah quest harian, dan cooldown petualangan.",
    fields: [
      { path: "rpg.enabled", label: "Aktifkan sistem RPG", type: "checkbox" },
      { path: "rpg.dailyCoins", label: "Credits hadiah harian", type: "number", min: 0, max: 1000000 },
      { path: "rpg.dailyXp", label: "XP hadiah harian", type: "number", min: 0, max: 1000000 },
      { path: "rpg.adventureCooldownSeconds", label: "Cooldown petualangan (detik)", type: "number", min: 0, max: 86400 },
      { path: "rpg.questCreditReward", label: "Hadiah Credits per quest", type: "number", min: 0, max: 100000000 },
      { path: "rpg.questPointReward", label: "Activity Points per quest", type: "number", min: 0, max: 100000000 },
      { path: "rpg.questBonusCreditReward", label: "Bonus Credits jika semua quest selesai", type: "number", min: 0, max: 100000000 },
      { path: "rpg.questBonusPointReward", label: "Bonus Activity Points jika semua quest selesai", type: "number", min: 0, max: 100000000 },
    ],
  },
  shop: {
    title: "Katalog toko",
    description: "Atur item yang dapat dibeli anggota dengan Credits. ID item harus unik, huruf kecil, angka, dan tanda hubung.",
    fields: [
      { path: "shop.items", label: "Daftar item (JSON)", type: "textarea", json: true, rows: 12, hint: "Setiap item memiliki id, name, description, dan price." },
    ],
  },
  moderation: {
    title: "Moderasi & AutoMod",
    description: "Kelola log dan filter otomatis untuk tautan, undangan, dan spam.",
    fields: [
      { path: "moderation.enabled", label: "Aktifkan moderasi", type: "checkbox" },
      { path: "moderation.logChannelId", label: "Kanal log moderasi", type: "channel" },
      { path: "moderation.antiSpam", label: "Hapus spam pesan", type: "checkbox" },
      { path: "moderation.antiLink", label: "Blokir tautan eksternal", type: "checkbox" },
      { path: "moderation.antiInvite", label: "Blokir undangan Discord", type: "checkbox" },
    ],
  },
};

function showNotice(message, isError = false) {
  const notice = $("#notice");
  notice.textContent = message;
  notice.className = `notice ${isError ? "error" : "success"}`;
  window.setTimeout(() => notice.classList.add("hidden"), 4500);
}

async function api(path, options = {}) {
  const headers = { ...(options.body ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) };
  if (options.method && options.method !== "GET") headers["X-CSRF-Token"] = state.session?.csrfToken || "";
  const response = await fetch(path, { ...options, headers, credentials: "same-origin" });
  if (response.status === 204) return null;
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Permintaan gagal.");
  return data;
}

function setVisible(element, visible) {
  element.classList.toggle("hidden", !visible);
}

async function initialize() {
  try {
    state.session = await api("/api/session");
    if (!state.session.authenticated) return;
    $("#account-name").textContent = state.session.user.username;
    setVisible($("#login-button"), false);
    setVisible($("#logout-button"), true);
    setVisible($("#login-view"), false);
    setVisible($("#dashboard-view"), true);
    state.guilds = await api("/api/guilds");
    populateGuilds();
  } catch (error) {
    showNotice(error.message, true);
  }
}

function populateGuilds() {
  const select = $("#guild-select");
  select.replaceChildren();
  if (!state.guilds.length) {
    select.add(new Option("Bot belum ada di server terkelola", ""));
    select.disabled = true;
    return;
  }
  for (const guild of state.guilds) select.add(new Option(guild.name, guild.id));
  select.disabled = false;
  select.addEventListener("change", () => loadGuild(select.value));
  loadGuild(state.guilds[0].id);
}

async function loadGuild(guildId) {
  state.guildId = guildId;
  try {
    state.config = await api(`/api/guilds/${guildId}/config`);
    state.channels = await api(`/api/guilds/${guildId}/channels`);
    await loadStats();
    if ($("#settings-page").classList.contains("hidden") === false) renderSettings(activePage);
  } catch (error) {
    showNotice(error.message, true);
  }
}

async function loadStats() {
  const stats = await api(`/api/guilds/${state.guildId}/stats`);
  $("#stat-members").textContent = stats.trackedMembers.toLocaleString("id-ID");
  $("#stat-xp").textContent = stats.totalXp.toLocaleString("id-ID");
  $("#stat-cases").textContent = stats.moderationCases.toLocaleString("id-ID");
  $("#stat-credits").textContent = stats.totalCredits.toLocaleString("id-ID");
  $("#stat-points").textContent = stats.totalActivityPoints.toLocaleString("id-ID");
}

let activePage = "overview";
function renderSettings(page) {
  const spec = pageFields[page];
  if (!spec || !state.config) return;
  $("#page-title").textContent = pageTitles[page];
  $("#settings-fields").replaceChildren();
  const heading = document.createElement("article");
  heading.className = "card section-intro";
  heading.innerHTML = `<p class="eyebrow">PENGATURAN SERVER</p><h2>${spec.title}</h2><p>${spec.description}</p>`;
  $("#settings-fields").append(heading);
  const formCard = document.createElement("article");
  formCard.className = "card form-card";
  for (const field of spec.fields) {
    const [section, key] = field.path.split(".");
    const value = state.config[section][key];
    const wrapper = document.createElement("label");
    wrapper.className = field.type === "checkbox" ? "field checkbox-field" : "field";
    const label = document.createElement("span");
    label.textContent = field.label;
    wrapper.append(label);
    let input;
    if (field.type === "checkbox") {
      input = document.createElement("input");
      input.type = "checkbox";
      input.checked = value;
    } else if (field.type === "channel") {
      input = document.createElement("select");
      input.add(new Option("Tidak dipilih", ""));
      for (const channel of state.channels) input.add(new Option(`#${channel.name}`, channel.id));
      input.value = value || "";
    } else {
      input = field.type === "textarea" ? document.createElement("textarea") : document.createElement("input");
      if (field.type === "number") {
        input.type = "number";
        input.min = field.min;
        input.max = field.max;
      }
      if (field.json) input.value = JSON.stringify(value, null, 2);
      else input.value = value;
      if (field.rows) input.rows = field.rows;
    }
    input.dataset.path = field.path;
    input.dataset.json = field.json ? "true" : "false";
    wrapper.append(input);
    if (field.hint) {
      const hint = document.createElement("small");
      hint.textContent = field.hint;
      wrapper.append(hint);
    }
    formCard.append(wrapper);
  }
  $("#settings-fields").append(formCard);
}

function activatePage(page) {
  if (!pageTitles[page]) return;
  activePage = page;
  document.querySelectorAll(".nav-item").forEach((item) => item.classList.toggle("active", item.dataset.page === page));
  setVisible($("#overview-page"), page === "overview");
  setVisible($("#settings-page"), Boolean(pageFields[page]));
  setVisible($("#quotes-page"), page === "quotes");
  setVisible($("#assistant-page"), page === "assistant");
  $("#page-title").textContent = pageTitles[page];
  if (pageFields[page]) renderSettings(page);
}

$("#navigation").addEventListener("click", (event) => {
  const button = event.target.closest("[data-page]");
  if (button) activatePage(button.dataset.page);
});

document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-jump]");
  if (button) activatePage(button.dataset.jump);
});

const quoteText = $("#quote-text");
const quoteAuthor = $("#quote-author");
const quotePreview = $("#quote-preview");
const quoteFonts = { serif: 'Georgia, "Times New Roman", serif', sans: 'Inter, ui-sans-serif, system-ui, sans-serif', mono: '"SFMono-Regular", Consolas, monospace' };
function updateQuotePreview() {
  $("#preview-quote").textContent = quoteText.value.trim() || "Kata-kata hebat dimulai dari sini.";
  $("#preview-author").textContent = `— ${quoteAuthor.value.trim() || "Anonim"}`;
  $("#quote-count").textContent = quoteText.value.length;
  quotePreview.style.setProperty("--quote-font-size", `${$("#quote-font-size").value}px`);
  quotePreview.style.setProperty("--quote-font-family", quoteFonts[$("#quote-font").value]);
  $("#font-size-value").textContent = `${$("#quote-font-size").value}px`;
  quotePreview.classList.toggle("ornament-hidden", !$("#quote-ornament").checked);
}
quoteText.addEventListener("input", updateQuotePreview);
quoteAuthor.addEventListener("input", updateQuotePreview);
$("#quote-font").addEventListener("change", updateQuotePreview);
$("#quote-font-size").addEventListener("input", updateQuotePreview);
$("#quote-ornament").addEventListener("change", updateQuotePreview);
document.querySelectorAll(".theme-option").forEach((button) => button.addEventListener("click", () => {
  document.querySelectorAll(".theme-option").forEach((option) => option.classList.toggle("selected", option === button));
  quotePreview.classList.remove("theme-nebula", "theme-sunset", "theme-forest", "theme-mono");
  quotePreview.classList.add(`theme-${button.dataset.theme}`);
}));

$("#download-quote").addEventListener("click", async () => {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1080;
  const context = canvas.getContext("2d");
  const themes = {
    nebula: { background: ["#17142b", "#30204a", "#151327"], accent: "#cfbaff" },
    sunset: { background: ["#391f32", "#8a4053", "#25182e"], accent: "#ffd1a8" },
    forest: { background: ["#102c2b", "#1f5147", "#102327"], accent: "#b6e3c6" },
    mono: { background: ["#202126", "#45464e", "#191a1e"], accent: "#f1f0ec" },
  };
  const themeName = [...quotePreview.classList].find((name) => name.startsWith("theme-"))?.slice(6) || "nebula";
  const theme = themes[themeName];
  const gradient = context.createLinearGradient(100, 100, 980, 980);
  gradient.addColorStop(0, theme.background[0]);
  gradient.addColorStop(0.52, theme.background[1]);
  gradient.addColorStop(1, theme.background[2]);
  context.fillStyle = gradient;
  context.fillRect(0, 0, 1080, 1080);
  context.strokeStyle = `${theme.accent}35`;
  context.lineWidth = 2;
  context.beginPath();
  context.arc(540, 540, 420, 0, Math.PI * 2);
  context.stroke();
  if ($("#quote-ornament").checked) {
    context.fillStyle = `${theme.accent}16`;
    context.beginPath();
    context.arc(890, 180, 150, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = theme.accent;
    context.globalAlpha = 0.75;
    context.font = "64px Georgia";
    context.fillText("✦", 855, 222);
    context.globalAlpha = 1;
  }
  context.fillStyle = theme.accent;
  context.globalAlpha = 0.72;
  context.font = "180px Georgia";
  context.fillText("“", 100, 350);
  context.globalAlpha = 1;
  const fontFamily = $("#quote-font").value === "serif" ? "Georgia, serif" : $("#quote-font").value === "mono" ? "monospace" : "Arial, sans-serif";
  const fontSize = Number($("#quote-font-size").value) * 2;
  context.font = `${fontSize}px ${fontFamily}`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  const words = quoteText.value.trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (context.measureText(candidate).width > 790 && line) {
      lines.push(line);
      line = word;
    } else line = candidate;
  }
  if (line) lines.push(line);
  const lineHeight = fontSize * 1.42;
  const firstY = 540 - ((lines.length - 1) * lineHeight) / 2;
  context.fillStyle = "#fff9";
  lines.forEach((text, index) => context.fillText(text, 540, firstY + index * lineHeight));
  context.fillStyle = theme.accent;
  context.fillRect(480, firstY + lines.length * lineHeight / 2 + 56, 120, 3);
  context.font = "30px Arial, sans-serif";
  context.fillStyle = "#ffffffc7";
  context.fillText(`— ${quoteAuthor.value.trim() || "Anonim"}`, 540, firstY + lines.length * lineHeight / 2 + 112);
  context.font = "17px Arial, sans-serif";
  context.globalAlpha = 0.62;
  context.fillText("GUILDVERSE  ·  WORDS TO LIVE BY", 540, 1000);
  context.globalAlpha = 1;
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) {
    showNotice("Quote card gagal dibuat. Coba lagi.", true);
    return;
  }
  const link = document.createElement("a");
  const downloadUrl = URL.createObjectURL(blob);
  link.href = downloadUrl;
  link.download = "guildverse-quote.png";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
});

const chatForm = $("#chat-form");
const chatInput = $("#chat-input");
function addChatMessage(role, text) {
  const message = document.createElement("div");
  message.className = `chat-message ${role}-message`;
  const avatar = document.createElement("span");
  avatar.className = "message-avatar";
  avatar.textContent = role === "assistant" ? "✦" : (state.session?.user.username?.[0] || "K").toUpperCase();
  const body = document.createElement("div");
  const label = document.createElement("small");
  label.textContent = role === "assistant" ? "GUILD COMPANION" : "KAMU";
  const content = document.createElement("p");
  content.textContent = text;
  body.append(label, content);
  message.append(avatar, body);
  $("#chat-messages").append(message);
  message.scrollIntoView({ block: "nearest", behavior: "smooth" });
}
function companionReply(prompt) {
  const text = prompt.toLocaleLowerCase("id");
  if (/event|acara|akhir pekan/.test(text)) return "Ide event: **Guild Quest Weekend** 🌙\n\n• Jumat — buka cerita quest dan bentuk party di channel #party-up.\n• Sabtu — misi berburu harta karun: sembunyikan petunjuk di beberapa channel.\n• Minggu — adakan boss battle dan umumkan pemenang.\n\nSiapkan hadiah XP atau item toko, lalu pin jadwalnya agar semua petualang tahu kapan harus berkumpul!";
  if (/announcement|pengumuman|update/.test(text)) return "✨ **Ada kabar baru dari guild!**\n\nPetualang, kami menyiapkan sesuatu yang seru untuk komunitas kita. Cek channel terbaru, ajak teman satu party, dan jangan lewatkan petualangan berikutnya!\n\nSampai jumpa di medan quest. ⚔️";
  if (/quest|misi|rpg/.test(text)) return "⚔️ **Quest: Cahaya yang Hilang**\n\nKabut turun di gerbang kota dan kristal penjaga mendadak padam. Kumpulkan party-mu, pecahkan petunjuk yang dibagikan moderator, lalu laporkan jawaban di #quest-board.\n\n**Hadiah:** 150 XP + 75 Credits untuk petualang yang menyelesaikan misi.";
  if (/channel|server|kategori|navigasi/.test(text)) return "Ide susunan server yang mudah dijelajahi:\n\n**✦ START HERE** — #welcome, #rules, #announcements\n**☕ COMMUNITY** — #general, #introductions, #media\n**⚔️ ADVENTURE** — #quest-board, #party-up, #leaderboard\n**🛠️ GUILD HALL** — #suggestions, #bot-commands\n\nMulai dengan channel penting saja agar server tetap terasa simpel saat member baru bergabung.";
  return `Ide untuk guild-mu ✨\n\n${prompt}\n\nMulailah dengan tujuan sederhana, pilih satu aktivitas yang bisa diikuti semua level member, lalu umumkan dengan jadwal dan cara ikut yang jelas. Tambahkan hadiah XP atau Credits agar petualangan makin menarik.\n\nCoba prompt cepat di samping untuk ide event, announcement, quest, atau channel server!`;
}
chatForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const prompt = chatInput.value.trim();
  if (!prompt) return;
  const sendButton = chatForm.querySelector('button[type="submit"]');
  if (sendButton.disabled) return;
  addChatMessage("user", prompt);
  chatInput.value = "";
  chatInput.style.height = "";
  sendButton.disabled = true;
  try {
    const result = await api("/api/assistant", {
      method: "POST",
      body: JSON.stringify({ prompt }),
    });
    addChatMessage("assistant", result.demo ? companionReply(prompt) : result.reply);
  } catch (error) {
    showNotice(error.message, true);
  } finally {
    sendButton.disabled = false;
    chatInput.focus();
  }
});
chatInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    chatForm.requestSubmit();
  }
});
$("#clear-chat").addEventListener("click", () => {
  $("#chat-messages").replaceChildren();
  addChatMessage("assistant", "Percakapan baru dimulai! Mau merancang event, announcement, quest, atau hal lain untuk guild-mu?");
});
document.querySelectorAll("[data-prompt]").forEach((button) => button.addEventListener("click", () => {
  chatInput.value = button.dataset.prompt;
  chatForm.requestSubmit();
  chatInput.focus();
}));
$("#today-label").textContent = new Intl.DateTimeFormat("id-ID", { weekday: "short", day: "numeric", month: "short" }).format(new Date());
updateQuotePreview();

$("#settings-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!state.guildId || !state.config) return;
  const nextConfig = structuredClone(state.config);
  try {
    for (const input of $("#settings-fields").querySelectorAll("[data-path]")) {
      const [section, key] = input.dataset.path.split(".");
      if (input.dataset.json === "true") nextConfig[section][key] = JSON.parse(input.value);
      else if (input.type === "checkbox") nextConfig[section][key] = input.checked;
      else if (input.type === "number") nextConfig[section][key] = Number(input.value);
      else nextConfig[section][key] = input.value;
    }
    state.config = await api(`/api/guilds/${state.guildId}/config`, {
      method: "PUT",
      body: JSON.stringify(nextConfig),
    });
    showNotice("Perubahan berhasil disimpan.");
    renderSettings(activePage);
  } catch (error) {
    showNotice(error instanceof SyntaxError ? "JSON toko tidak valid." : error.message, true);
  }
});

$("#logout-button").addEventListener("click", async () => {
  try {
    await api("/auth/logout", { method: "POST" });
    window.location.reload();
  } catch (error) {
    showNotice(error.message, true);
  }
});

$("#login-button").addEventListener("click", () => {
  window.location.assign("/auth/login");
});

initialize();
