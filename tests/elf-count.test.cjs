const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const source = fs.readFileSync(path.join(__dirname, "../mods/hogwarts-banner/main.js"), "utf8")
  .replace(/^import .*;\n/gm, "")
  .replace("export default class", "class");

function load(overrides = {}) {
  const context = vm.createContext({ View: class {}, ...overrides });
  vm.runInContext(source, context);
  return context;
}

const mcp = "bash -c make server";
const processes = [
  "10 1 S devin",
  "11 10 S /usr/local/bin/devin acp --process-model=in-process",
  "12 11 S /bin/bash -c make server",
  "13 12 S sh -c infrastructure",
  "14 11 S /bin/bash -c run tests",
  "15 14 S sh -c nested test command",
  "16 11 Z bash -c finished",
  "20 1 S droid",
  "21 20 S bash -c run tests",
  "22 20 S bash -c make server",
  "30 1 S devin",
  "31 30 S /usr/local/bin/devin acp --process-model=in-process",
  "32 31 S bash -c another session",
].join("\n");

test("Devin ACP tools count once, excluding MCP, nested shells and zombies", () => {
  const c = load();
  assert.deepEqual(Array.from(c.processWorkers(processes,
    [{ pid: 10, name: "devin" }, { pid: 20, name: "droid" }, { pid: 30, name: "devin" }, null],
    new Set([mcp]))), [1, 1, 1, 0]);
});

test("idle ACP host and unrelated daemon tools do not count", () => {
  const c = load();
  const ps = "10 1 S devin\n11 10 S devin acp\n40 1 S devin daemon\n41 40 S bash -c work";
  assert.deepEqual(Array.from(c.processWorkers(ps, [{ pid: 10, name: "devin" }], new Set())), [0]);
});

for (const [screen, expected] of [
  ["Claude Sonnet 5.5 Medium · 9 subagents (5 running) ↓ Context: 88k / 1.0M tokens (9%)", 5],
  ["Claude Sonnet 5.5 Medium · 9 subagents (4 running) ↓ Context: 88k / 1.0M tokens (9%)", 4],
  ["Claude Sonnet 5.5 Medium · 9 subagents ↓ Context: 113k / 1.0M tokens (11%)", 0],
  ["Model · 1 subagent (1 running)", 1],
  ["Model · 9 subagents (0 running)", 0],
  ["✓ Ran reviewer subagent · Background subagent started.\n✓ Subagent completed", 0],
  ["", 0],
]) {
  test(`current screen subagents: ${JSON.stringify(screen)}`, () => {
    assert.equal(load().devinSubagentCount(screen), expected);
  });
}

test("scanner combines Droid registry, Devin screen and ACP tools per terminal", async () => {
  const c = load({
    agents: () => [{ address: "t1", tab: "droid-tab" }, { address: "t2", tab: "devin-tab" }, { address: "remote/t3" }],
    terminals: () => [{ parent: "t2", state: "live" }],
    window: () => ({ platform: "macos" }),
    home: () => "/home/test",
    readTextFile: async (file) => {
      if (file.endsWith("/.config/devin/mcp_config.json")) {
        return JSON.stringify({ mcpServers: { server: { command: "/bin/bash", args: ["-c", "make server"] } } });
      }
      throw new Error("not found");
    },
    exec: async (cmd) => cmd === "ps"
      ? { code: 0, stdout: processes }
      : { code: 0, stdout: JSON.stringify({ invocations: [
        { status: "running", hostPid: 20 }, { status: "completed", hostPid: 20 },
        { status: "running", hostPid: 999 },
      ] }) },
    hc: async ([command, address]) => ({ stdout: JSON.stringify(command === "get"
      ? { foreground: { pid: address === "t1" ? 20 : 10, name: address === "t1" ? "droid" : "devin", cwd: "/work" } }
      : { text: "Model · 9 subagents (5 running)" }) }),
    shared: () => ({}),
    setShared: (key, value) => { c.published = JSON.parse(JSON.stringify(value)); },
  });
  const counts = await c.scanWorkers();
  assert.deepEqual(JSON.parse(JSON.stringify(counts)), { t1: 2, t2: 6 });
  c.publishTabElves(counts);
  assert.deepEqual(c.published, { "droid-tab": 2, "devin-tab": 7 });
});

test("failed or malformed Devin screen reads clear the subagent count", async () => {
  assert.equal(await load({ hc: async () => { throw new Error("offline"); } }).devinSubagents("t1"), 0);
  assert.equal(await load({ hc: async () => ({ stdout: "invalid" }) }).devinSubagents("t1"), 0);
});
