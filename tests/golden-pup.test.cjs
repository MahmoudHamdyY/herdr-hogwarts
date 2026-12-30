const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const source = fs.readFileSync(path.join(__dirname, "../mods/golden-pup/brain.js"), "utf8")
  .replace(/^export /gm, "");

function load() {
  const context = vm.createContext({});
  vm.runInContext(`${source}\nthis.api = { SPRITE, MODES, modeOf, lines, allLines, lineAt, pickSpot, perchSpot, bedLine, route, jumpPeak, jumpMs, travelMs, nextAction };`, context);
  return context.api;
}

const plain = (v) => JSON.parse(JSON.stringify(v));
const seq = (...values) => { let i = 0; return () => values[i++ % values.length]; };
const ground = { x: 268, y: 941, width: 1236, height: 8 };
const player = { x: 0, y: 749, width: 268, height: 52 };
// Two panes stacked: header tops at 138 and 470, both spanning the work area.
const headers = [
  { pane: "p1", tab: "t", x: 276, y: 138, width: 1220 },
  { pane: "p2", tab: "t", x: 276, y: 470, width: 1220 },
];

test("unknown or missing puppy option falls back to mischief", () => {
  const b = load();
  assert.equal(b.modeOf(undefined), "mischief");
  assert.equal(b.modeOf("__proto__"), "mischief");
  assert.equal(b.modeOf("chaos"), "chaos");
});

test("lines: the ground, each pane border, a nap line in Spaces and the player perch", () => {
  const b = load();
  const map = plain(b.lines({ ground, top: 138, player, headers }));
  assert.deepEqual(map.walk.map((l) => [l.id, l.y, l.x0, l.x1]), [
    ["ground", 941, 280, 268 + 1236 - 76 - 12],
    ["pane:p1", 138, 288, 276 + 1220 - 76 - 12],
    ["pane:p2", 470, 288, 276 + 1220 - 76 - 12],
  ]);
  assert.deepEqual([map.nap.x0, map.nap.x1], [12, 268 - 76 - 12]);
  assert.ok(map.nap.y > 138 && map.nap.y < 749);
  assert.deepEqual([map.perch.y, map.perch.x0, map.perch.x1], [749, 12, 180]);
});

test("lines are null until the work area is measured; a folded sidebar has no nap line", () => {
  const b = load();
  assert.equal(b.lines({ ground: null, top: 138 }), null);
  assert.equal(plain(b.lines({ ground: { ...ground, x: 76 }, top: 138, player })).nap, null);
});

test("walking on the same line never jumps", () => {
  const b = load();
  const map = b.lines({ ground, top: 138, player, headers });
  const steps = plain(b.route({ x: 300, y: 941 }, map.walk[0], { x: 900, y: 941 }, map.walk[0]));
  assert.deepEqual(steps.map((s) => s.kind), ["walk"]);
});

test("moving between stacked panes is one jump, never a vertical walk", () => {
  const b = load();
  const map = b.lines({ ground, top: 138, player, headers });
  const steps = plain(b.route({ x: 700, y: 941 }, map.walk[0], { x: 1100, y: 470 }, map.walk[2]));
  assert.deepEqual(steps.map((s) => s.kind), ["jump", "walk"]);
  assert.equal(steps[0].from.x, 700);
  assert.equal(steps[0].to.y, 470);
  assert.equal(steps[0].to.x, 748, "hops up to 48 px toward the target");
  for (const s of steps.filter((x) => x.kind === "walk")) assert.equal(s.from.y, s.to.y);
});

test("lines without shared x range: walk to the near end, leap across", () => {
  const b = load();
  const map = b.lines({ ground, top: 138, player, headers });
  const steps = plain(b.route({ x: 900, y: 941 }, map.walk[0], { x: 50, y: map.nap.y }, map.nap));
  assert.deepEqual(steps.map((s) => s.kind), ["walk", "jump", "walk"]);
  assert.equal(steps[0].to.x, 280);
  assert.deepEqual(steps[1].to, { x: 180, y: map.nap.y });
});

test("off every line (pane closed): jump straight to the target", () => {
  const b = load();
  const map = b.lines({ ground, top: 138, player, headers });
  const from = { x: 500, y: 300 };
  assert.equal(b.lineAt(b.allLines(map), from), null);
  assert.deepEqual(plain(b.route(from, null, { x: 600, y: 941 }, map.walk[0])).map((s) => s.kind), ["jump"]);
});

test("jumps arc above the higher line and take longer for longer leaps", () => {
  const b = load();
  assert.deepEqual(plain(b.jumpPeak({ x: 100, y: 941 }, { x: 200, y: 470 })), { x: 150, y: 434 });
  assert.ok(b.jumpMs({ x: 0, y: 941 }, { x: 0, y: 138 }) > b.jumpMs({ x: 0, y: 941 }, { x: 0, y: 900 }));
  assert.equal(b.jumpMs({ x: 0, y: 0 }, { x: 0, y: 5000 }), 1200);
  assert.ok(b.travelMs(600, true) < b.travelMs(600, false));
});

test("pranks need music playing, a mischievous mode and an elapsed cooldown", () => {
  const b = load();
  const base = { now: 10 * 60 * 1000, lastPrankAt: 0, rng: seq(0, 0.9, 0.1) };
  assert.equal(b.nextAction({ ...base, mode: "mischief", playing: true }).kind, "prank");
  assert.notEqual(b.nextAction({ ...base, mode: "mischief", playing: false, rng: seq(0, 0.9) }).kind, "prank");
  assert.notEqual(b.nextAction({ ...base, mode: "good", playing: true, rng: seq(0, 0.9) }).kind, "prank");
  assert.notEqual(b.nextAction({ ...base, mode: "mischief", playing: true, lastPrankAt: base.now - 1000, rng: seq(0, 0.9) }).kind, "prank");
  assert.equal(b.nextAction({ ...base, mode: "chaos", playing: true, rng: seq(0.2, 0.7) }).action, "next");
});

test("perch spot centres the puppy on the player's top edge", () => {
  const b = load();
  const map = b.lines({ ground, top: 138, player, headers });
  assert.deepEqual(plain(b.perchSpot(map.perch, player)), { x: 96, y: 749 });
});

test("bedtime keeps the puppy in bed, even with music playing in chaos mode", () => {
  const b = load();
  const a = plain(b.nextAction({ mode: "chaos", bedtime: true, playing: true, now: 1e9, lastPrankAt: 0, rng: seq(0.5) }));
  assert.equal(a.kind, "bed");
  assert.equal(a.pose, "sleep");
  assert.equal(b.nextAction({ mode: "chaos", bedtime: true, playing: true, now: 1e9, lastPrankAt: 0, rng: seq(0.1) }).pose, "sit");
});

test("the bed is a single spot that routes like any other line", () => {
  const b = load();
  const map = b.lines({ ground, top: 138, player, headers, bed: { cx: 52, y: 822 } });
  assert.deepEqual(plain(map.bed), { id: "bed", kind: "bed", x0: 12, x1: 12, y: 822 });
  assert.ok(b.allLines(map).includes(map.bed));
  const steps = plain(b.route({ x: 700, y: 470 }, map.walk[2], { x: 12, y: 822 }, map.bed));
  assert.deepEqual(steps.map((s) => s.kind), ["walk", "jump"]);
  assert.deepEqual(steps[1].to, { x: 12, y: 822 });
  const stay = plain(b.route({ x: 12, y: 822 }, map.bed, { x: 12, y: 822 }, map.bed));
  assert.deepEqual(stay, [], "already in bed: no movement");
  assert.equal(b.lines({ ground, top: 138, player, headers }).bed, null);
});

test("pranks can pause, skip or go back; without music it may still hang out on the player", () => {
  const b = load();
  const base = { mode: "chaos", playing: true, now: 1e9, lastPrankAt: 0 };
  assert.equal(b.nextAction({ ...base, rng: seq(0.1, 0.2) }).action, "toggle");
  assert.equal(b.nextAction({ ...base, rng: seq(0.1, 0.9) }).action, "prev");
  assert.equal(b.nextAction({ ...base, playing: false, rng: seq(0.5) }).kind, "perch");
});
