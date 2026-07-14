import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("package exposes install, quality and production build scripts", async () => {
  const pkg = JSON.parse(await readFile("package.json", "utf8"));
  assert.equal(pkg.type, "module");
  assert.match(pkg.engines.node, /\^20\.19\.0/);
  assert.equal(pkg.scripts.dev, "node server/dev.mjs");
  assert.equal(pkg.scripts.server, "node server/index.js");
  assert.equal(pkg.scripts.build, "vite build");
  assert.equal(pkg.scripts.lint, "node scripts/lint.mjs");
  assert.equal(pkg.scripts.test, "node --test tests/*.test.mjs");
});

test("environment example documents required backend integration variables", async () => {
  const envExample = await readFile(".env.example", "utf8");
  for (const key of [
    "EXECUTOR_PLATFORM_PORT",
    "EPB_BACKEND_URL",
    "EPB_INTEGRATION_API_KEY",
    "EXECUTOR_AUTH_SECRET"
  ]) {
    assert.match(envExample, new RegExp(`^${key}=`, "m"));
  }
  const unsafeLocalValues = new RegExp(
    `${["local-dev-integration", "key"].join("-")}|${["local-executor-platform", "secret"].join("-")}`,
    "i"
  );
  assert.doesNotMatch(envExample, unsafeLocalValues);
});

test("client API uses real HTTP requests and has no static demo backend", async () => {
  const apiSource = await readFile("src/api.js", "utf8");
  const staticDemoBackend = new RegExp(
    `${["VITE", "STATIC", "DEMO"].join("_")}|demo${"Api"}|${["DEMO", "STORE_KEY"].join("_")}|epb_executor_netlify_${"store"}`,
    "i"
  );
  assert.match(apiSource, /fetch\(path/);
  assert.doesNotMatch(apiSource, staticDemoBackend);
});

test("server exposes core executor workflow endpoints", async () => {
  const serverSource = await readFile("server/index.js", "utf8");
  for (const endpoint of [
    'app.post("/api/auth/register"',
    'app.post("/api/auth/login"',
    'app.get("/api/customer-organizations/by-bin/:bin"',
    'app.post("/api/requests"',
    'app.post("/api/documents/upload"',
    'app.post("/api/requests/:id/send-documents"',
    'app.post("/api/documents/:id/revoke"'
  ]) {
    assert.ok(serverSource.includes(endpoint), `Missing endpoint: ${endpoint}`);
  }
});
