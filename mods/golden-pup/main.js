// Golden Pup: a golden retriever puppy that walks along pane borders, jumps between
// panes, naps in the Spaces list, hangs out on the Spotify player (and, while music
// plays, now and then pounces on it), and goes to its bed for focus time. Pane
// borders come from hogwarts-pane headers (shared "golden-pup.lines").
//
// One mod, three roles. The layout block under the terminals is the controller: it
// measures the work area and moves the puppy. A layout block with `props.bed` is the
// bed: clicking it toggles bedtime. The puppy itself is a frameless overlay window
// of this same mod, opened with `props.sprite`.

import { View, div, image } from "gpui-kit";
import {
  theme,
  props,
  openOverlay,
  closeOverlay,
  shared,
  setShared,
  panes,
  focused,
  settings,
  layoutOptions,
  window,
  checking,
  exec,
  notify,
  nextCommand,
} from "herdr";
import * as brain from "./brain.js";

const SPRITES = "mods/golden-pup/sprites";
// The puppy window that should be showing. Shared (not localStorage, which is
// per props) so every copy, including windows left over from a reload, sees it.
const SPRITE_KEY = "golden-pup.sprite";
const WINDOW_KEY = "golden-pup.window";
const LINES_KEY = "golden-pup.lines";
const FIG = { width: 64, height: 48, left: 6, top: 16 };
const BED_KEY = "golden-pup.bed";
const BEDTIME_KEY = "golden-pup.bedtime";
const DEFAULT_NAME = "Horus";
// bed.svg in the bed block; `surface` is the cushion line the puppy lies on.
const BED_ART = { width: 88, height: 26, inset: 10, surface: 16 };
const SPOTIFY_VERBS = { toggle: "playpause", next: "next track", prev: "previous track" };
const PRANK_TOASTS = {
  toggle: "pounced on Spotify and paused your music",
  next: "pounced on Spotify and skipped your song",
  prev: "pounced on Spotify and went back a song",
};

const isBedtime = () => shared(BEDTIME_KEY) === true;
const toggleBed = () => setShared(BEDTIME_KEY, !isBedtime());
const musicPlaying = () => shared("spotify.now")?.state === "playing";
// Commands arrive as "bed" or "golden-pup.bed".
const commandName = (cmd) => String(typeof cmd === "string" ? cmd : cmd?.name ?? "").split(".").pop();

const pick = (list) => list[Math.floor(Math.random() * list.length)];

function wait(cx, ms) {
  return new Promise((resolve) => cx.timer.after(ms, () => resolve()));
}

export default class GoldenPup extends View {
  init(_props, cx) {
    const p = props() ?? {};
    this.isMeasure = Boolean(p.measure);
    this.isSprite = Boolean(p.sprite);
    this.isBed = !this.isSprite && Boolean(p.bed);
    this.bedSize = null;
    if (this.isMeasure || this.isBed) return;
    if (this.isSprite) this.initSprite(p, cx);
    else this.initController(p, cx);
  }

  async close() {
    if (!this.isSprite && !this.isMeasure && !this.isBed) this.hide();
  }

  // ---- controller ---------------------------------------------------------

  initController(p, cx) {
    this.ground = null;
    this.groundSize = null;
    this.measured = false;
    this.pos = null;
    this.dir = "r";
    this.overlay = null;
    this.lastPrankAt = 0;
    this.name = typeof p.name === "string" && p.name ? p.name : DEFAULT_NAME;
    this.top = Number(p.top) || 0;
    this.right = Number(p.right) || 0;
    if (checking()) return;
    const stale = shared(SPRITE_KEY);
    if (stale) closeOverlay(stale);
    setShared(SPRITE_KEY, null);
    this.listen(cx);
    cx.spawn(async (cx) => this.live(cx));
  }

  async live(cx) {
    for (;;) {
      // One bad step (a pane vanishing mid-route) must not end the puppy for the session.
      try {
        await this.tick(cx);
      } catch (e) {
        console.log(`golden-pup: ${e?.stack ?? e}`);
        await wait(cx, 3000);
      }
    }
  }

  async tick(cx) {
    const mode = brain.modeOf(layoutOptions().puppy);
    if (!brain.MODES[mode].visible) {
      this.hide();
      await wait(cx, 3000);
      return;
    }
    const map = this.lineMap();
    if (!map || window()?.visible === false) {
      await wait(cx, 2000);
      return;
    }
    const bedtime = isBedtime();
    if (!this.pos || !this.overlay) {
      this.pos ??= bedtime && map.bed ? { x: map.bed.x0, y: map.bed.y } : brain.pickSpot(pick(map.walk), Math.random);
      this.show(bedtime ? "sleep" : "sit");
    }
    const action = brain.nextAction({
      mode,
      bedtime,
      playing: musicPlaying(),
      now: Date.now(),
      lastPrankAt: this.lastPrankAt,
      rng: Math.random,
    });
    await this.perform(cx, action, map);
  }

  listen(cx) {
    cx.spawn(async () => {
      for (;;) {
        const cmd = await nextCommand();
        if (!cmd) break;
        if (commandName(cmd) === "bed") toggleBed();
      }
    });
  }

  // Only the shown tab's pane borders count; a zoomed pane hides its siblings.
  lineMap() {
    const tab = focused()?.tab;
    const inTab = panes().filter((p) => p.tab === tab);
    const zoomed = inTab.find((p) => p.zoomed);
    const shown = new Set((zoomed ? [zoomed] : inTab).map((p) => p.pane));
    const headers = Object.values(shared(LINES_KEY) ?? {}).filter((h) => shown.has(h.pane) && h.tab === tab);
    return brain.lines({ ground: this.groundBounds(), top: this.top, player: shared("spotify.player"), bed: shared(BED_KEY), headers });
  }

  async perform(cx, a, map) {
    switch (a.kind) {
      case "bed": {
        if (map.bed) {
          const spot = { x: map.bed.x0, y: map.bed.y };
          if (!(await this.go(cx, map, map.bed, spot, true))) return;
          this.dir = "r";
        }
        this.show(a.pose);
        break;
      }
      case "wander": {
        const line = pick(map.walk);
        if (!(await this.go(cx, map, line, brain.pickSpot(line, Math.random), a.run))) return;
        this.show("sit");
        break;
      }
      case "nap": {
        const line = map.nap ?? pick(map.walk);
        if (!(await this.go(cx, map, line, brain.pickSpot(line, Math.random), false))) return;
        this.show("sleep");
        break;
      }
      case "perch": {
        const player = shared("spotify.player");
        if (map.perch && player) {
          if (!(await this.go(cx, map, map.perch, brain.perchSpot(map.perch, player), false))) return;
        }
        this.show(map.perch && musicPlaying() ? "vibe" : "sit");
        break;
      }
      case "play":
        this.show("play");
        break;
      case "sit":
        this.show("sit");
        break;
      case "prank":
        await this.prank(cx, a, map);
        return;
    }
    await this.rest(cx, a.ms, a.kind === "bed");
  }

  // Waits `ms`, cut short as soon as bedtime starts or ends.
  async rest(cx, ms, inBed) {
    const until = Date.now() + ms;
    while (Date.now() < until && isBedtime() === inBed) await wait(cx, Math.min(300, until - Date.now()));
  }

  async prank(cx, a, map) {
    const player = shared("spotify.player");
    if (!player || !map.perch) return;
    if (!(await this.go(cx, map, map.perch, brain.perchSpot(map.perch, player), true))) return;
    // Spotify may have stopped while the puppy was on its way.
    if (!musicPlaying()) {
      this.show("sit");
      await this.rest(cx, 3000, false);
      return;
    }
    this.show("pounce");
    await wait(cx, 900);
    this.lastPrankAt = Date.now();
    try {
      await exec("osascript", ["-e", `tell application "Spotify" to ${SPOTIFY_VERBS[a.action]}`], { timeout: 5000 });
      notify({ title: this.name, body: PRANK_TOASTS[a.action], level: "info" });
    } catch (e) {
      console.log(`golden-pup: Spotify prank failed: ${e?.message ?? e}`);
    }
    this.show("guilty");
    await this.rest(cx, 4000, false);
  }

  // Returns false when bedtime flipped mid-route, so the caller can rethink.
  async go(cx, map, line, to, run) {
    const inBed = isBedtime();
    const from = brain.lineAt(brain.allLines(map), this.pos);
    for (const step of brain.route(this.pos, from, to, line)) {
      if (isBedtime() !== inBed) return false;
      if (step.to.x !== step.from.x) this.dir = step.to.x > step.from.x ? "r" : "l";
      if (step.kind === "walk") await this.walk(cx, step, run);
      else await this.jump(cx, step);
      this.pos = step.to;
    }
    return true;
  }
  async walk(cx, { from, to }, run) {
    const { width, height, foot } = brain.SPRITE;
    const x0 = Math.min(from.x, to.x);
    const duration = brain.travelMs(Math.abs(to.x - from.x), run);
    this.open(
      { pose: run ? "run" : "walk", dir: this.dir, from: { x: from.x - x0, y: 0 }, to: { x: to.x - x0, y: 0 }, duration },
      { x: x0, y: from.y - foot },
      Math.abs(to.x - from.x) + width,
      height,
    );
    await wait(cx, duration + 60);
  }

  async jump(cx, { from, to }) {
    const { width, height, foot } = brain.SPRITE;
    const peak = brain.jumpPeak(from, to);
    const x0 = Math.min(from.x, to.x);
    const y0 = peak.y - foot;
    const rel = (p) => ({ x: p.x - x0, y: p.y - foot - y0 });
    const duration = brain.jumpMs(from, to);
    this.open(
      { pose: "jump", dir: this.dir, from: rel(from), peak: rel(peak), to: rel(to), duration },
      { x: x0, y: y0 },
      Math.abs(to.x - from.x) + width,
      Math.max(from.y, to.y) - peak.y + height,
    );
    await wait(cx, duration + 60);
  }
  show(pose) {
    const { width, height, foot } = brain.SPRITE;
    this.open({ pose, dir: this.dir }, { x: this.pos.x, y: this.pos.y - foot }, width, height);
  }

  // Open the new window before closing the old one so the puppy never blinks out.
  open(spriteProps, at, width, height) {
    const id = openOverlay({
      mod: "golden-pup",
      kind: "window",
      frame: "none",
      at: { x: Math.round(at.x), y: Math.round(at.y) },
      width: Math.round(width),
      height: Math.round(height),
      props: { ...spriteProps, sprite: true },
    });
    const old = this.overlay;
    this.overlay = id;
    setShared(SPRITE_KEY, id);
    if (old) closeOverlay(old);
  }

  hide() {
    if (!this.overlay) return;
    closeOverlay(this.overlay);
    this.overlay = null;
    setShared(SPRITE_KEY, null);
  }

  // Until the pointer moves (which reports real bounds), estimate the strip's place
  // from the window size and the strip's own size: it sits at the bottom, `right` px
  // from the window's right edge.
  groundBounds() {
    if (this.ground) return this.ground;
    const win = shared(WINDOW_KEY);
    if (!this.groundSize || !(win?.width > 0)) return null;
    const { width, height } = this.groundSize;
    return { x: win.width - this.right - width, y: win.height - height, width, height };
  }

  measureWindow() {
    if (this.measured || checking()) return;
    this.measured = true;
    openOverlay({ mod: "golden-pup", kind: "window", frame: "none", at: { x: 0, y: 0 }, width: 1, height: 1, props: { measure: true } });
  }

  trackGround(b) {
    const zoom = Number(settings().zoom) || 1;
    this.ground = { x: b.x / zoom, y: b.y / zoom, width: b.width / zoom, height: b.height / zoom };
  }

  // ---- sprite ---------------------------------------------------------------

  initSprite(p, cx) {
    this.at = p.from ?? { x: 0, y: 0 };
    this.phase = null;
    this.petUntil = 0;
    if (checking()) return;
    // A reload can leave an old controller's last window behind; only the window
    // the controller recorded most recently may stay.
    cx.timer.every(1000, () => {
      const current = shared(SPRITE_KEY);
      if (p.overlay && current !== p.overlay) closeOverlay(p.overlay);
    });
    if (!p.to) return;
    if (p.peak) {
      const half = Math.round(p.duration / 2);
      cx.timer.after(40, (cx) => {
        this.phase = "up";
        this.at = p.peak;
        cx.notify();
      });
      cx.timer.after(40 + half, (cx) => {
        this.phase = "down";
        this.at = p.to;
        cx.notify();
      });
      return;
    }
    cx.timer.after(40, (cx) => {
      this.at = p.to;
      cx.notify();
    });
  }
  pet(cx) {
    this.petUntil = Date.now() + 1800;
    cx.notify();
    cx.timer.after(1850, (cx) => cx.notify());
  }

  layer(file, dir, motion, top = 0) {
    return div()
      .absolute()
      .left(0)
      .top(top)
      .child(
        image(`${SPRITES}/${file}-${dir}.svg`)
          .w(FIG.width)
          .h(FIG.height)
          .relative()
          .when(Boolean(motion), (el) => el.loop(motion.prop, motion)),
      );
  }

  // Positioned elements keep their offsets; motion goes on an inner relative
  // element so `loop("top")` nudges it instead of replacing the position.
  hop(el, motion) {
    return div().relative().w_full().h_full().loop(motion.prop, motion).child(el);
  }

  figure(pose, dir) {
    const box = (inner) => div().absolute().left(FIG.left).top(FIG.top).w(FIG.width).h(FIG.height).child(inner);
    const stage = () => div().relative().w(FIG.width).h(FIG.height);
    const moving = (period, bob) =>
      stage()
        .child(this.layer("legs-far", dir, { prop: "top", from: -3, to: 0, period }))
        .child(this.layer("legs-near", dir, { prop: "top", from: 0, to: -3, period }))
        .child(this.layer("body", dir, { prop: "top", from: 0, to: -bob, period: Math.max(100, period / 2) }));
    const sitting = (wagPeriod) =>
      stage()
        .child(this.layer("tail", dir, { prop: "left", from: -1.5, to: 1.5, period: wagPeriod }))
        .child(this.layer("sit", dir, { prop: "top", from: 0, to: -0.8, period: 2400 }));

    switch (pose) {
      case "walk":
        return box(moving(380, 1.5));
      case "run":
        return box(moving(220, 2.5));
      case "pounce":
        return box(this.hop(moving(160, 3), { prop: "top", from: 0, to: -12, period: 420 }));
      case "jump":
        return box(
          stage()
            .child(this.layer("legs-far", dir, null, -4))
            .child(this.layer("legs-near", dir, null, -4))
            .child(this.layer("body", dir, null)),
        );
      case "sleep":
        return box(stage().child(this.layer("sleep", dir, { prop: "top", from: 0, to: 1, period: 2800 })));
      case "play":
        return box(this.hop(sitting(300), { prop: "top", from: 0, to: -3, period: 700 }));
      case "vibe":
        return box(this.hop(sitting(260), { prop: "top", from: 0, to: -2, period: 520 }));
      case "pet":
        return box(sitting(180));
      default:
        return box(sitting(520));
    }
  }

  extras(pose, dir, t) {
    const near = (x) => (dir === "r" ? x : brain.SPRITE.width - x - 12);
    const at = (left, top, child) => div().absolute().left(left).top(top).child(child);
    switch (pose) {
      case "sleep":
        return at(
          near(50),
          28,
          div().text_size(11).font_semibold().text_color(t.accent).frames(["z", "z z", "z z Z", "z z Z", ""], 520),
        );
      case "play":
        return at(
          dir === "r" ? 60 : 4,
          46,
          image(`${SPRITES}/ball.svg`).w(12).h(12).relative().loop("top", { from: 0, to: -22, period: 700, easing: "ease-out" }),
        );
      case "pet":
        return at(
          near(44),
          0,
          div().relative().text_size(12).text_color("#F07C8C").loop("top", { from: 6, to: -2, period: 900 }).child("♥ ♥"),
        );
      case "vibe":
        return at(
          near(46),
          0,
          div()
            .relative()
            .text_size(12)
            .font_semibold()
            .text_color("#1DB954")
            .loop("top", { from: 8, to: -2, period: 1100 })
            .frames(["♪", "♪ ♫", "♫ ♪", "♪"], 550),
        );
      case "guilty":
        return at(near(40), 0, div().text_size(10).font_semibold().text_color(t.accent).child("oops!"));
      default:
        return null;
    }
  }
  renderSprite() {
    const t = theme();
    const p = props() ?? {};
    const dir = p.dir === "l" ? "l" : "r";
    const pose = Date.now() < this.petUntil ? "pet" : p.pose ?? "sit";
    const extra = this.extras(pose, dir, t);
    const pup = div()
      .id("pup")
      .absolute()
      .left(this.at.x)
      .top(this.at.y)
      .w(brain.SPRITE.width)
      .h(brain.SPRITE.height)
      .when(Boolean(p.duration), (el) => {
        const duration = p.peak ? Math.round(p.duration / 2) : p.duration;
        const rise = this.phase === "up" ? "ease-out" : this.phase === "down" ? "ease-in" : "linear";
        return el.transition("left", { duration, easing: "linear" }).transition("top", { duration, easing: rise });
      })
      .cursor_pointer()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => this.pet(cx))
      .child(this.figure(pose, dir))
      .when(Boolean(extra), (el) => el.child(extra));
    return div().id("root").size_full().relative().child(pup);
  }

  // ---- bed --------------------------------------------------------------------

  // The bed art is centred vertically, and horizontally too when the sidebar is a rail.
  bedOffset() {
    const width = this.bedSize?.width ?? 0;
    const height = this.bedSize?.height ?? BED_ART.height;
    const left = width > 0 && width < 160 ? Math.max(0, Math.round((width - BED_ART.width) / 2)) : BED_ART.inset;
    return { left, top: Math.max(0, Math.round((height - BED_ART.height) / 2)) };
  }

  // The bed's spot in window px: the cushion's middle and the line the puppy lies on.
  trackBed(b) {
    const zoom = Number(settings().zoom) || 1;
    const { left, top } = this.bedOffset();
    const next = {
      cx: Math.round(b.x / zoom + left + BED_ART.width / 2),
      y: Math.round(b.y / zoom + top + BED_ART.surface),
    };
    const cur = shared(BED_KEY);
    if (cur?.cx !== next.cx || cur?.y !== next.y) setShared(BED_KEY, next);
  }

  renderBed() {
    const t = theme();
    const on = isBedtime();
    const name = typeof props()?.name === "string" && props().name ? props().name : DEFAULT_NAME;
    const compact = (this.bedSize?.width ?? 268) < 160;
    return div()
      .id("bed")
      .size_full()
      .flex()
      .flex_row()
      .items_center()
      .when(compact, (el) => el.justify_center())
      .when(!compact, (el) => el.pl(BED_ART.inset).pr(8))
      .gap(8)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_size_change((size, cx) => {
        const zoom = Number(settings().zoom) || 1;
        this.bedSize = { width: size.width / zoom, height: size.height / zoom };
        cx.notify();
      })
      .on_window_mouse_move((e) => e.bounds && this.trackBed(e.bounds))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => toggleBed())
      .child(image(`${SPRITES}/bed.svg`).flex_none().w(BED_ART.width).h(BED_ART.height))
      .when(!compact, (el) =>
        el.child(
          div()
            .flex_1()
            .min_w(0)
            .flex()
            .flex_col()
            .gap(1)
            .child(
              div()
                .text_size(11.5)
                .font_semibold()
                .truncate()
                .text_color(on ? t.accent : t.foreground)
                .child(on ? "Focus mode" : `${name}'s bed`),
            )
            .child(
              div()
                .text_size(10.5)
                .truncate()
                .text_color(t.muted)
                .child(on ? `Click to wake ${name}` : "Click for focus time"),
            ),
        ),
      );
  }
  render() {
    if (this.isMeasure) return this.renderMeasure();
    if (this.isBed) return this.renderBed();
    if (this.isSprite) return this.renderSprite();
    return div()
      .id("root")
      .size_full()
      .on_size_change((size) => {
        const zoom = Number(settings().zoom) || 1;
        const next = { width: size.width / zoom, height: size.height / zoom };
        if (this.groundSize && this.groundSize.width !== next.width) this.measured = false;
        this.groundSize = next;
        this.ground = null;
        this.measureWindow();
      })
      .on_window_mouse_move((e) => e.bounds && this.trackGround(e.bounds));
  }

  // A full-window, invisible window that reports the window size once and closes.
  renderMeasure() {
    return div()
      .id("root")
      .size_full()
      .on_size_change((size) => {
        const zoom = Number(settings().zoom) || 1;
        setShared(WINDOW_KEY, { width: size.width / zoom, height: size.height / zoom });
        closeOverlay(props().overlay);
      });
  }
}
