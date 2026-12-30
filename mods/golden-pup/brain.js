// Pure decision logic for golden-pup: the lines the puppy stands on, how it gets
// from one to another, and what it does next. Kept free of herdr imports so it
// can be unit-tested in Node.
//
// Points are foot positions: `x` is the sprite window's left edge and `y` is the
// line its paws stand on, both in window px.

export const SPRITE = { width: 76, height: 66, foot: 62 };

export const MODES = {
  away: { visible: false, prank: 0, cooldown: Infinity },
  good: { visible: true, prank: 0, cooldown: Infinity },
  mischief: { visible: true, prank: 0.06, cooldown: 4 * 60 * 1000 },
  chaos: { visible: true, prank: 0.35, cooldown: 30 * 1000 },
};

const DEFAULT_MODE = "mischief";
const PAD = 12;
const WALK_PX_PER_S = 110;
const RUN_PX_PER_S = 280;
const JUMP_HEIGHT = 36;
const HOP_REACH = 48;
// The sleeping sprite's middle, from the sprite window's left edge.
const BED_CENTER = 40;

export function modeOf(value) {
  return Object.hasOwn(MODES, value) ? value : DEFAULT_MODE;
}

function span(id, kind, x, width, y, sprite) {
  const x0 = Math.round(x + PAD);
  const x1 = Math.round(x + width - sprite.width - PAD);
  return x1 >= x0 && y - sprite.foot >= 0 ? { id, kind, x0, x1, y: Math.round(y) } : null;
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Lines in window px. `ground` is the strip under the terminals, `headers` are the
 * shown panes' header bounds (their top edge is the pane's border), `top` is where
 * the sidebar lists start, `player` is the Spotify player's bounds and `bed` the
 * bed's spot, if shown. `walk` lines are where the puppy roams, `nap` runs through
 * the Spaces list, `perch` is the player's top edge and `bed` is where it stays at
 * bedtime.
 */
export function lines({ ground, top, player, bed, headers = [], sprite = SPRITE }) {
  if (!ground || !(ground.width > 0) || !(ground.y > 0)) return null;
  const walk = [
    span("ground", "walk", ground.x, ground.width, ground.y, sprite),
    ...headers.map((h) => span(`pane:${h.pane}`, "walk", h.x, h.width, h.y, sprite)),
  ].filter(Boolean);
  if (!walk.length) return null;
  const listsBottom = player?.y > top ? player.y : ground.y - 180;
  const napY = Math.round(top + (listsBottom - top) * 0.45);
  const nap = napY - sprite.foot >= top - 24 ? span("nap", "nap", 0, ground.x, napY, sprite) : null;
  const perch = player ? span("player", "perch", player.x, player.width, player.y, sprite) : null;
  return { walk, nap, perch, bed: bedLine(bed, sprite) };
}

export function allLines(map) {
  return map ? [...map.walk, map.nap, map.perch, map.bed].filter(Boolean) : [];
}

/** The line a point stands on, or null when its line is gone (a pane closed, a resize). */
export function lineAt(list, p) {
  return list.find((l) => Math.abs(l.y - p.y) < 1 && p.x >= l.x0 - 1 && p.x <= l.x1 + 1) ?? null;
}

export function pickSpot(line, rng) {
  return { x: Math.round(line.x0 + rng() * (line.x1 - line.x0)), y: line.y };
}

export function perchSpot(perch, player, sprite = SPRITE) {
  return { x: clamp(Math.round(player.x + player.width / 2 - sprite.width / 2), perch.x0, perch.x1), y: perch.y };
}

/**
 * The bed is a single spot: `bed.cx` is the cushion's middle and `bed.y` the line
 * the sleeping puppy lies on, both in window px.
 */
export function bedLine(bed, sprite = SPRITE) {
  if (!bed || !Number.isFinite(bed.cx) || !(bed.y - sprite.foot >= 0)) return null;
  const x = Math.max(0, Math.round(bed.cx - BED_CENTER));
  return { id: "bed", kind: "bed", x0: x, x1: x, y: Math.round(bed.y) };
}
/**
 * Steps from `from` (on line `a`, or null when off every line) to `to` on line `b`:
 * walk along the current line, jump once to the other line, walk to the spot.
 * Lines that share x range get a short hop; otherwise it leaps off the nearer end.
 */
export function route(from, a, to, b) {
  const steps = [];
  const at = () => (steps.length ? steps[steps.length - 1].to : from);
  const walk = (p) => {
    if (Math.abs(p.x - at().x) >= 4) steps.push({ kind: "walk", from: at(), to: p });
  };
  if (a && a.id === b.id) {
    walk(to);
    return steps;
  }
  if (!a) {
    steps.push({ kind: "jump", from, to });
    return steps;
  }
  const lo = Math.max(a.x0, b.x0);
  const hi = Math.min(a.x1, b.x1);
  let takeoff;
  let landing;
  if (lo <= hi) {
    takeoff = clamp(from.x, lo, hi);
    const toward = Math.sign(to.x - takeoff) * Math.min(HOP_REACH, Math.abs(to.x - takeoff));
    landing = clamp(takeoff + toward, b.x0, b.x1);
  } else {
    takeoff = b.x1 < a.x0 ? a.x0 : a.x1;
    landing = clamp(takeoff, b.x0, b.x1);
  }
  walk({ x: takeoff, y: a.y });
  steps.push({ kind: "jump", from: at(), to: { x: landing, y: b.y } });
  walk(to);
  return steps;
}

/** The top of a jump's arc: above the higher of the two lines, halfway across. */
export function jumpPeak(from, to) {
  return { x: Math.round((from.x + to.x) / 2), y: Math.min(from.y, to.y) - JUMP_HEIGHT };
}

export function jumpMs(from, to) {
  return Math.round(clamp(380 + 0.55 * Math.hypot(to.x - from.x, to.y - from.y), 380, 1200));
}

export function travelMs(distance, run) {
  const ms = (distance / (run ? RUN_PX_PER_S : WALK_PX_PER_S)) * 1000;
  return Math.round(clamp(ms, 350, 6000));
}

function between(rng, lo, hi) {
  return Math.round(lo + rng() * (hi - lo));
}

function prankAction(rng) {
  const r = rng();
  if (r < 0.45) return "toggle";
  if (r < 0.85) return "next";
  return "prev";
}

/**
 * At bedtime (focus) the puppy stays in its bed, sleeping or now and then sitting
 * up, whatever else is going on. Pranks need music playing and a mode that allows them.
 */
export function nextAction({ mode, bedtime, playing, now, lastPrankAt, rng }) {
  if (bedtime) return { kind: "bed", pose: rng() < 0.2 ? "sit" : "sleep", ms: between(rng, 15000, 45000) };
  const m = MODES[modeOf(mode)];
  if (playing && m.prank > 0 && now - lastPrankAt >= m.cooldown && rng() < m.prank) {
    return { kind: "prank", action: prankAction(rng) };
  }
  const r = rng();
  if (r < 0.32) return { kind: "wander", run: rng() < 0.45, ms: between(rng, 3000, 8000) };
  if (r < 0.48) return { kind: "play", ms: between(rng, 6000, 12000) };
  if (r < 0.62) return { kind: "perch", ms: between(rng, 6000, 14000) };
  if (r < 0.8) return { kind: "nap", ms: between(rng, 20000, 60000) };
  return { kind: "sit", ms: between(rng, 4000, 9000) };
}
