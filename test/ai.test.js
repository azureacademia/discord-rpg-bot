import test from "node:test";
import assert from "node:assert/strict";
import { aiProviderSummary, generateAiResponse, testAiProviders } from "../src/ai.js";

test("provider summaries expose readiness and key counts without exposing credentials", () => {
  const summary = aiProviderSummary({
    GROQ_API_KEYS: "groq-key-one, groq-key-two,groq-key-one",
    OPENAI_API_KEY: "legacy-openai-key",
  });
  const groq = summary.find((provider) => provider.name === "Groq");
  const openai = summary.find((provider) => provider.name === "OpenAI");

  assert.equal(groq.configured, true);
  assert.equal(groq.keyCount, 2);
  assert.equal(openai.configured, true);
  assert.equal(openai.keyCount, 1);
  assert.equal(JSON.stringify(summary).includes("groq-key"), false);
  assert.equal(JSON.stringify(summary).includes("legacy-openai-key"), false);
});

test("AI completion retries another provider key after an authentication error", async () => {
  const calls = [];
  const result = await generateAiResponse("Buat ide quest", {
    env: { GROQ_API_KEYS: "invalid-key,working-key" },
    fetchImpl: async (_url, options) => {
      calls.push(options.headers.Authorization);
      if (options.headers.Authorization === "Bearer invalid-key") {
        return { ok: false, status: 401 };
      }
      return {
        ok: true,
        json: async () => ({ choices: [{ message: { content: "Quest siap!" } }] }),
      };
    },
  });

  assert.deepEqual(calls, ["Bearer invalid-key", "Bearer working-key"]);
  assert.equal(result.reply, "Quest siap!");
  assert.equal(result.provider, "Groq");
  assert.equal(JSON.stringify(result).includes("working-key"), false);
});

test("provider diagnostics distinguish missing keys from an invalid API key", async () => {
  const results = await testAiProviders({
    env: { GROQ_API_KEYS: "invalid-key" },
    fetchImpl: async () => ({ ok: false, status: 403 }),
  });
  const groq = results.find((provider) => provider.name === "Groq");
  const gemini = results.find((provider) => provider.name === "Gemini");

  assert.deepEqual(
    { configured: groq.configured, healthy: groq.healthy, detail: groq.detail },
    { configured: true, healthy: false, detail: "HTTP 403" },
  );
  assert.equal(gemini.configured, false);
  assert.equal(gemini.detail, "API key belum diatur.");
  assert.equal(JSON.stringify(results).includes("invalid-key"), false);
});

test("provider diagnostics verify that the configured model is listed", async () => {
  const results = await testAiProviders({
    env: { GROQ_API_KEYS: "working-key", GROQ_MODEL: "guild-model" },
    fetchImpl: async (url) => {
      assert.match(url, /\/models$/);
      return {
        ok: true,
        json: async () => ({ data: [{ id: "guild-model" }] }),
      };
    },
  });
  const groq = results.find((provider) => provider.name === "Groq");
  assert.equal(groq.healthy, true);
  assert.equal(groq.model, "guild-model");
});
