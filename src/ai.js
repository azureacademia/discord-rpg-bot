const systemPrompt = "Kamu Guild Companion untuk komunitas Discord berbahasa Indonesia. Bantu dengan ide event, announcement, quest RPG, dan pengelolaan komunitas. Jawab ramah, praktis, ringkas, dan aman. Jangan mengaku telah melakukan tindakan pada server.";
const timeoutMs = 8000;

const definitions = [
  {
    name: "Gemini",
    keysEnv: "GEMINI_API_KEYS",
    modelEnv: "GEMINI_MODEL",
    defaultModel: "gemini-2.5-flash",
    kind: "gemini",
    endpoint: "https://generativelanguage.googleapis.com/v1beta/models",
  },
  {
    name: "Groq",
    keysEnv: "GROQ_API_KEYS",
    modelEnv: "GROQ_MODEL",
    defaultModel: "llama-3.3-70b-versatile",
    endpoint: "https://api.groq.com/openai/v1",
  },
  {
    name: "OpenAI",
    keysEnv: "OPENAI_API_KEYS",
    legacyKeysEnv: "OPENAI_API_KEY",
    modelEnv: "OPENAI_MODEL",
    defaultModel: "gpt-4o-mini",
    endpoint: "https://api.openai.com/v1",
  },
  {
    name: "OpenRouter",
    keysEnv: "OPENROUTER_API_KEYS",
    modelEnv: "OPENROUTER_MODEL",
    defaultModel: "openai/gpt-4o-mini",
    endpoint: "https://openrouter.ai/api/v1",
  },
  {
    name: "DeepSeek",
    keysEnv: "DEEPSEEK_API_KEYS",
    modelEnv: "DEEPSEEK_MODEL",
    defaultModel: "deepseek-chat",
    endpoint: "https://api.deepseek.com",
  },
];

const keyCursors = new Map();

function parseKeys(value) {
  return [...new Set((value || "").split(/[,\n;]/).map((key) => key.trim()).filter(Boolean))];
}

function configuredProviders(env) {
  return definitions.map((definition) => {
    const keys = parseKeys(env[definition.keysEnv] || env[definition.legacyKeysEnv]);
    return {
      ...definition,
      keys,
      model: env[definition.modelEnv]?.trim() || definition.defaultModel,
    };
  });
}

function getUrls(provider, key) {
  if (provider.kind === "gemini") {
    const query = new URLSearchParams({ key });
    const modelPath = provider.model.replace(/^models\//, "");
    return {
      completion: `${provider.endpoint}/${encodeURIComponent(modelPath)}:generateContent?${query}`,
      models: `${provider.endpoint}?${query}`,
    };
  }
  return {
    completion: `${provider.endpoint}/chat/completions`,
    models: `${provider.endpoint}/models`,
  };
}

function authHeaders(provider, key) {
  return provider.kind === "gemini"
    ? { "Content-Type": "application/json" }
    : { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
}

function errorLabel(error) {
  if (error?.name === "TimeoutError" || error?.name === "AbortError") return "timeout";
  return "network error";
}

async function fetchJson(fetchImpl, url, options = {}) {
  let response;
  try {
    response = await fetchImpl(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
  } catch (error) {
    return { ok: false, error: errorLabel(error) };
  }
  if (!response.ok) return { ok: false, error: `HTTP ${response.status}`, status: response.status };
  try {
    return { ok: true, data: await response.json() };
  } catch {
    return { ok: false, error: "invalid JSON response" };
  }
}

async function requestCompletion(provider, key, prompt, fetchImpl) {
  const urls = getUrls(provider, key);
  const headers = authHeaders(provider, key);
  let body;
  if (provider.kind === "gemini") {
    body = JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { maxOutputTokens: 500, temperature: 0.7 },
    });
  } else {
    body = JSON.stringify({
      model: provider.model,
      max_tokens: 500,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: prompt },
      ],
    });
  }
  const result = await fetchJson(fetchImpl, urls.completion, { method: "POST", headers, body });
  if (!result.ok) return result;
  const reply = provider.kind === "gemini"
    ? result.data.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("")
    : result.data.choices?.[0]?.message?.content;
  if (typeof reply !== "string" || !reply.trim()) return { ok: false, error: "empty or invalid response" };
  return { ok: true, reply: reply.trim() };
}

function rotatedKeys(provider) {
  const cursor = keyCursors.get(provider.name) || 0;
  return provider.keys.map((key, offset) => ({
    key,
    index: (cursor + offset) % provider.keys.length,
  }));
}

function shouldTryNextKey(result) {
  return result.status === 401 || result.status === 403 || result.status === 429;
}

export function aiProviderSummary(env = process.env) {
  return configuredProviders(env).map(({ name, model, keys }) => ({
    name,
    model,
    configured: keys.length > 0,
    keyCount: keys.length,
  }));
}

export async function generateAiResponse(prompt, { env = process.env, fetchImpl = fetch } = {}) {
  const providers = configuredProviders(env).filter((provider) => provider.keys.length > 0);
  const failures = [];
  for (const provider of providers) {
    for (const { key, index } of rotatedKeys(provider)) {
      const result = await requestCompletion(provider, key, prompt, fetchImpl);
      if (result.ok) {
        keyCursors.set(provider.name, (index + 1) % provider.keys.length);
        return { reply: result.reply, provider: provider.name, model: provider.model };
      }
      failures.push(`${provider.name} key ${index + 1}: ${result.error}`);
      if (!shouldTryNextKey(result)) break;
    }
  }
  const error = new Error(failures.length
    ? `Semua provider AI gagal: ${failures.join("; ")}.`
    : "Belum ada API key AI yang dikonfigurasi.");
  error.status = 502;
  throw error;
}

async function probeProvider(provider, fetchImpl) {
  const urls = getUrls(provider, provider.keys[0]);
  let lastError = "tidak dapat dihubungi";
  for (let index = 0; index < provider.keys.length; index += 1) {
    const key = provider.keys[index];
    const result = await fetchJson(fetchImpl, urls.models, { headers: authHeaders(provider, key) });
    if (!result.ok) {
      lastError = result.error;
      if (shouldTryNextKey(result)) continue;
      break;
    }
    const modelIds = provider.kind === "gemini"
      ? (result.data.models || []).map((model) => model.name?.replace(/^models\//, ""))
      : (result.data.data || []).map((model) => model.id);
    if (!modelIds.includes(provider.model)) {
      return {
        name: provider.name,
        configured: true,
        healthy: false,
        model: provider.model,
        keyCount: provider.keys.length,
        detail: "API key valid, tetapi model tidak ditemukan di daftar model akun ini.",
      };
    }
    return {
      name: provider.name,
      configured: true,
      healthy: true,
      model: provider.model,
      keyCount: provider.keys.length,
    };
  }
  return {
    name: provider.name,
    configured: true,
    healthy: false,
    model: provider.model,
    keyCount: provider.keys.length,
    detail: lastError,
  };
}

export async function testAiProviders({ env = process.env, fetchImpl = fetch } = {}) {
  const providers = configuredProviders(env);
  return Promise.all(providers.map((provider) => provider.keys.length
    ? probeProvider(provider, fetchImpl)
    : Promise.resolve({
      name: provider.name,
      configured: false,
      healthy: false,
      model: provider.model,
      detail: "API key belum diatur.",
    })));
}
