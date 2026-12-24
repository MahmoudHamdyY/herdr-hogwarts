// Full-width Hogwarts top banner: displays the Castle, live wizard & house-elf
// counts, and animated running elves + magical graphics when agents are active.

import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, terminals, theme, run, window, exec, hc, checking, home, readTextFile, shared, setShared } from "herdr";

const HP_WIZARDS = [
  { name: "Harry", house: "#c53030" },
  { name: "Hermione", house: "#c53030" },
  { name: "Dumbledore", house: "#c53030" },
  { name: "McGonagall", house: "#c53030" },
  { name: "Snape", house: "#22c55e" },
  { name: "Luna", house: "#3b82f6" },
  { name: "Sirius", house: "#c53030" },
  { name: "Lupin", house: "#c53030" },
  { name: "Ron", house: "#c53030" },
  { name: "Neville", house: "#c53030" },
  { name: "Cedric", house: "#eab308" },
  { name: "Flitwick", house: "#3b82f6" },
];

function hashAddress(addr) {
  let h = 0;
  for (let i = 0; i < addr.length; i++) {
    h = ((h << 5) - h + addr.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

function wizardFor(address) {
  const addr = String(address ?? "");
  if (/(?:^|\/)t1$/.test(addr)) return HP_WIZARDS[0];
  const others = HP_WIZARDS.slice(1);
  return others[hashAddress(addr) % others.length];
}

const WORKER_PROGRAMS = new Set(["bash", "sh", "zsh", "fish", "droid"]);
const MCP_CONFIG = ".factory/mcp.json";
const DEVIN_MCP_CONFIG = ".config/devin/mcp_config.json";
const SUBAGENT_REGISTRY = ".factory/state/task-invocations.json";
const SCAN_MS = 3000;
const SCAN_TIMEOUT_MS = 8000;
const ELVES_KEY = "hogwarts.elves";

// Stdio MCP servers are long-lived shell children of the agent too; they are
// not work, so drop processes whose command line is a configured server's.
async function mcpCommands(folders) {
  const paths = [...new Set(folders)].map((dir) => `${dir}/${MCP_CONFIG}`);
  paths.push(`${home()}/${DEVIN_MCP_CONFIG}`);
  const files = await Promise.all(
    paths.map((path) => readTextFile(path).catch(() => null)),
  );
  const commands = new Set();
  for (const text of files) {
    let servers = null;
    try { servers = JSON.parse(text ?? "null")?.mcpServers; } catch {}
    for (const s of Object.values(servers ?? {})) {
      if (typeof s?.command !== "string") continue;
      commands.add(normalizeCommand([s.command, ...(Array.isArray(s.args) ? s.args : [])].join(" ").trim()));
    }
  }
  return commands;
}

function normalizeCommand(command) {
  return command.replace(/^\S+/, (program) => program.split("/").pop().replace(/^-/, ""));
}

function processWorkers(text, foreground, servers) {
  const children = new Map();
  for (const line of text.split("\n")) {
    const m = line.trim().match(/^(\d+)\s+(\d+)\s+(\S+)\s+(.+)$/);
    if (!m || m[3].startsWith("Z")) continue;
    const command = normalizeCommand(m[4].trim());
    const list = children.get(Number(m[2])) ?? [];
    list.push({ pid: Number(m[1]), command, name: command.split(/\s/)[0] });
    children.set(Number(m[2]), list);
  }
  const count = (pid, devin, visited = new Set()) => {
    if (visited.has(pid)) return 0;
    visited.add(pid);
    let n = 0;
    for (const child of children.get(pid) ?? []) {
      if (servers.has(child.command)) continue;
      // Devin's ACP host is infrastructure, not an elf. Its tool shells
      // belong to this terminal, unlike a shared daemon's other sessions.
      if (devin && /^devin\s+acp(?:\s|$)/.test(child.command)) {
        n += count(child.pid, true, visited);
      } else if (WORKER_PROGRAMS.has(child.name)) {
        n++;
      }
    }
    return n;
  };
  return foreground.map((f) => f?.pid ? count(f.pid, f.name === "devin") : 0);
}

function devinSubagentCount(text) {
  // Read only the current screen, not scrollback or completed launch tools.
  const matches = [...text.matchAll(/(?:·|\|)\s*\d+\s+subagents?\s+\((\d+)\s+running\)/g)];
  return Number(matches[matches.length - 1]?.[1] ?? 0);
}

async function devinSubagents(address) {
  try {
    const result = await hc(["read", address, "--json"]);
    return devinSubagentCount(JSON.parse(result.stdout).text ?? "");
  } catch { return 0; }
}

// Agents like Droid run tools and sub-agents as shell/droid child processes
// that never become hc terminals, so count them from the process table.
async function scanWorkers() {
  const local = agents().filter((a) => !a.address.includes("/"));
  if (!local.length || window()?.platform === "windows") return {};
  const [ps, ...details] = await Promise.all([
    exec("ps", ["-axww", "-o", "pid=,ppid=,stat=,command="], { timeout: 5000 }),
    ...local.map((a) => hc(["get", a.address, "--json"]).catch(() => null)),
  ]);
  if (ps.code !== 0) return {};
  const foreground = details.map((d) => {
    try { return JSON.parse(d?.stdout ?? "null")?.foreground ?? null; } catch { return null; }
  });
  const servers = await mcpCommands([home(), ...foreground.map((f) => f?.cwd).filter(Boolean)]);
  const workers = processWorkers(ps.stdout, foreground, servers);
  const [subagents, devin] = await Promise.all([
    runningSubagents(),
    Promise.all(local.map((a, i) => foreground[i]?.name === "devin" ? devinSubagents(a.address) : 0)),
  ]);
  const counts = {};
  local.forEach((a, i) => {
    const pid = foreground[i]?.pid;
    const n = pid ? workers[i] + (subagents.get(pid) ?? 0) + devin[i] : 0;
    if (n) counts[a.address] = n;
  });
  return counts;
}

// Droid's Task sub-agents run inside the droid process, so they never show in
// ps. Droid records them with the pid of the droid process hosting them.
async function runningSubagents() {
  const byHost = new Map();
  const file = await exec("cat", [`${home()}/${SUBAGENT_REGISTRY}`], { timeout: 5000 }).catch(() => null);
  if (file?.code !== 0) return byHost;
  let invocations = [];
  try { invocations = JSON.parse(file.stdout)?.invocations ?? []; } catch {}
  for (const x of invocations) {
    if (x?.status !== "running" || !Number.isInteger(x.hostPid)) continue;
    byHost.set(x.hostPid, (byHost.get(x.hostPid) ?? 0) + 1);
  }
  return byHost;
}

// Tabs read this to mark the ones with elves running: { [tab id]: elves }.
function publishTabElves(workers) {
  const tabOf = new Map(agents().map((a) => [a.address, a.tab]));
  const byTab = {};
  const add = (tab, n) => { if (tab) byTab[tab] = (byTab[tab] ?? 0) + n; };
  for (const [address, n] of Object.entries(workers)) add(tabOf.get(address), n);
  for (const k of terminals()) if (k.parent && k.state === "live") add(tabOf.get(k.parent), 1);
  if (JSON.stringify(byTab) !== JSON.stringify(shared(ELVES_KEY) ?? {})) setShared(ELVES_KEY, byTab);
}

export default class HogwartsBanner extends View {
  init(_props, cx) {
    this.workers = {};
    if (checking()) return;
    const scan = (cx) => {
      if (this.scanning || window()?.visible === false) return;
      this.scanning = true;
      cx.spawn(async (cx) => {
        // hc() has no timeout of its own; a call that never settles must not
        // freeze the counts, so give up and show no elves for that round.
        let next = {};
        try {
          next = (await Promise.race([scanWorkers(), cx.sleep(SCAN_TIMEOUT_MS).then(() => ({}))])) ?? {};
        } catch {}
        this.scanning = false;
        if (JSON.stringify(next) !== JSON.stringify(this.workers)) {
          this.workers = next;
          cx.notify();
        }
        publishTabElves(next);
      });
    };
    scan(cx);
    cx.timer.every(SCAN_MS, scan);
  }
  render() {
    const t = theme();
    const w = window();
    const hasMacLights = w && w.buttons === false && !w.fullscreen;

    const allAgents = agents();
    const allTerminals = terminals();
    const liveHelpers = allTerminals.filter((k) => k.parent && k.state === "live");

    const workers = this.workers ?? {};
    const workerCount = Object.values(workers).reduce((sum, n) => sum + n, 0);
    const elfCount = liveHelpers.length + workerCount;
    const working = allAgents.filter((a) => a.status === "working" || workers[a.address]);
    const blocked = allAgents.filter((a) => a.status === "blocked");
    const done = allAgents.filter((a) => a.status === "done");
    const activeCount = working.length + liveHelpers.filter((k) => k.status === "working").length + workerCount;

    const pill = (label, color, bg) =>
      h_flex()
        .px(8)
        .py(3)
        .rounded(6)
        .gap(5)
        .items_center()
        .bg(bg)
        .border(1)
        .border_color(color)
        .text_size(11)
        .font_semibold()
        .text_color(color)
        .child(label);

    return h_flex()
      .id("hogwarts-banner")
      .size_full()
      .bg(t.chrome)
      .border_b(1)
      .border_color(t.border)
      .pl(hasMacLights ? 86 : 16)
      .pr(16)
      .gap(16)
      .items_center()
      .justify_between()
      // Left: Castle crest + title + house/status counts
      .child(
        h_flex()
          .gap(12)
          .items_center()
          .flex_none()
          .child(
            image("mods/hogwarts-banner/icons/magic-wand.svg")
              .w(72)
              .h(60)
              .flex_none(),
          )
          .child(
            svg("mods/marauders-side/icons/deathly-hallows.svg")
              .size(28)
              .flex_none()
              .text_color(t.accent),
          )
          .child(
            v_flex()
              .gap(5)
              .child(
                h_flex()
                  .gap(6)
                  .items_center()
                  .child(
                    pill(
                      `${allAgents.length} ${allAgents.length === 1 ? "Wizard" : "Wizards"}`,
                      t.accent,
                      t.surface,
                    ),
                  )
                  .when(elfCount > 0, (el) =>
                    el.child(
                      pill(
                        `${elfCount} ${elfCount === 1 ? "Elf" : "Elves"}`,
                        t.done,
                        t.surface,
                      ),
                    ),
                  )
                  .when(blocked.length > 0, (el) =>
                    el.child(
                      pill(
                        `${blocked.length} Needs Wand`,
                        t.blocked,
                        t.blocked + "26",
                      ),
                    ),
                  ),
              ),
          ),
      )
      // Center: Animated Enchanted Stage (running elves when active, calm castle when idle)
      .child(
        h_flex()
          .flex_1()
          .min_w(0)
          .h(64)
          .px(14)
          .rounded(10)
          .bg(t.surface)
          .border(1)
          .border_color(activeCount > 0 ? t.accent : t.border)
          .items_center()
          .justify_between()
          .gap(12)
          .when(activeCount > 0, (el) =>
            el
              .child(
                h_flex()
                  .gap(10)
                  .items_center()
                  .flex_none()
                  .child(
                    div()
                      .relative()
                      .w(66)
                      .h(40)
                      .child(
                        image("mods/hogwarts-banner/icons/elf-running.svg")
                          .w(40)
                          .h(40)
                          .relative()
                          .loop("left", { from: 0, to: 22, period: 950 }),
                      ),
                  )
                  .child(
                    image("mods/hogwarts-banner/icons/cauldron.svg")
                      .w(34)
                      .h(34)
                      .flex_none()
                      .loop("opacity", { from: 0.72, to: 1, period: 1100 }),
                  )
                  .when(elfCount > 0, (row) =>
                    row.child(
                      image("mods/hogwarts-banner/icons/elf-running.svg")
                        .w(34)
                        .h(34)
                        .flex_none()
                        .loop("opacity", { from: 0.65, to: 1, period: 800 }),
                    ),
                  ),
              )
              .child(
                h_flex()
                  .flex_1()
                  .min_w(0)
                  .gap(6)
                  .items_center()
                  .overflow_hidden()
                  .children(
                    working.slice(0, 4).map((a) => {
                      const wiz = wizardFor(a.address);
                      return h_flex()
                        .id(`banner-wiz-${a.address}`)
                        .px(9)
                        .py(4)
                        .gap(6)
                        .rounded(7)
                        .bg(t.raised)
                        .border(1)
                        .border_color(wiz.house)
                        .items_center()
                        .cursor_pointer()
                        .hover((s) => s.bg(t.hover))
                        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
                        .on_click(() => run("pane.focus", { pane: a.pane }))
                        .child(
                          svg("mods/marauders-side/icons/wand.svg")
                            .size(12)
                            .text_color(t.working),
                        )
                        .child(
                          div()
                            .text_size(12)
                            .font_semibold()
                            .text_color(t.foreground)
                            .child(wiz.name),
                        )
                        .child(
                          div()
                            .text_size(11)
                            .text_color(t.muted)
                            .truncate()
                            .child(a.space_name ?? ""),
                        );
                    }),
                  ),
              )
              .child(
                svg("mods/marauders-side/icons/deathly-hallows.svg")
                  .size(20)
                  .flex_none()
                  .text_color(t.working)
                  .spin(2400),
              ),
          )
          .when(activeCount === 0, (el) =>
            el
              .child(
                h_flex()
                  .gap(10)
                  .items_center()
                  .child(
                    image("mods/hedwig-toast/hedwig.svg")
                      .w(32)
                      .h(32)
                      .flex_none(),
                  )
                  .child(
                    v_flex()
                      .gap(1)
                      .child(
                        div()
                          .text_size(12.5)
                          .font_semibold()
                          .text_color(t.foreground)
                          .child("The Great Hall is Quiet"),
                      )
                      .child(
                        div()
                          .text_size(11)
                          .text_color(t.muted)
                          .child(
                            done.length > 0
                              ? `${done.length} owl post arrived · Click an agent to inspect`
                              : "Start an agent to summon wizards & house-elves",
                          ),
                      ),
                  ),
              )
              .child(
                svg("mods/marauders-side/icons/snitch.svg")
                  .size(20)
                  .flex_none()
                  .text_color(t.accent)
                  .loop("opacity", { from: 0.55, to: 1, period: 1600 }),
              ),
          ),
      )
      // Right: Quick blocked-agent jump button if any agent needs attention
      .when(blocked.length > 0, (el) =>
        el.child(
          h_flex()
            .id("banner-blocked-jump")
            .px(12)
            .py(7)
            .gap(6)
            .rounded(8)
            .bg(t.solid)
            .border(1)
            .border_color(t.accent)
            .items_center()
            .cursor_pointer()
            .hover((s) => s.opacity(0.9))
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
            .on_click(() => run("pane.focus", { pane: blocked[0].pane }))
            .child(
              image("mods/marauders-side/icons/lost-owl.svg")
                .w(18)
                .h(18)
                .relative()
                .loop("top", { from: -2, to: 2, period: 600 }),
            )
            .child(
              div()
                .text_size(12)
                .font_semibold()
                .text_color(t.solid_foreground)
                .child(`Answer ${wizardFor(blocked[0].address).name}`),
            ),
        ),
      );
  }
}
