const $ = (selector) => document.querySelector(selector);
const state = { session: null, guilds: [], guildId: null, config: null, channels: [] };
const pageTitles = {
  overview: "Ringkasan",
  welcome: "Welcome & goodbye",
  leveling: "Leveling & XP",
  rpg: "RPG & ekonomi",
  shop: "Toko item",
  moderation: "Moderasi & AutoMod",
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
    description: "Atur hadiah harian, petualangan, dan aktif/nonaktifkan perintah RPG.",
    fields: [
      { path: "rpg.enabled", label: "Aktifkan sistem RPG", type: "checkbox" },
      { path: "rpg.dailyCoins", label: "Koin hadiah harian", type: "number", min: 0, max: 1000000 },
      { path: "rpg.dailyXp", label: "XP hadiah harian", type: "number", min: 0, max: 1000000 },
      { path: "rpg.adventureCooldownSeconds", label: "Cooldown petualangan (detik)", type: "number", min: 0, max: 86400 },
    ],
  },
  shop: {
    title: "Katalog toko",
    description: "Atur item yang dapat dibeli anggota dengan koin. ID item harus unik, huruf kecil, angka, dan tanda hubung.",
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

$("#navigation").addEventListener("click", (event) => {
  const button = event.target.closest("[data-page]");
  if (!button) return;
  activePage = button.dataset.page;
  document.querySelectorAll(".nav-item").forEach((item) => item.classList.toggle("active", item === button));
  setVisible($("#overview-page"), activePage === "overview");
  setVisible($("#settings-page"), activePage !== "overview");
  $("#page-title").textContent = pageTitles[activePage];
  if (activePage !== "overview") renderSettings(activePage);
});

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
