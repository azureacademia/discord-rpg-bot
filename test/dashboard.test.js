import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { database } from "../src/database.js";
import { startDashboard } from "../src/dashboard.js";

test("dashboard serves the app and protects server APIs before login", async () => {
  const client = { guilds: { cache: new Map() } };
  const server = startDashboard(client, database, 0);
  await once(server, "listening");
  const address = server.address();
  try {
    const root = await fetch(`http://127.0.0.1:${address.port}/`);
    assert.equal(root.status, 200);
    assert.match(root.headers.get("content-security-policy"), /default-src 'self'/);
    assert.match(await root.text(), /Dashboard RPG Bot/);

    const session = await fetch(`http://127.0.0.1:${address.port}/api/session`);
    assert.deepEqual(await session.json(), { authenticated: false });
    const guilds = await fetch(`http://127.0.0.1:${address.port}/api/guilds`);
    assert.equal(guilds.status, 401);
  } finally {
    server.close();
    await once(server, "close");
  }
});
