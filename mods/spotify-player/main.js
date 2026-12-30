// Spotify Player: shows the current Spotify track with prev / play-pause / next.
// Publishes "spotify.now" (player state) and "spotify.player" (its window bounds)
// so other mods, like golden-pup, can react to and reach the player.

import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, exec, checking, shared, setShared, settings, window, nextCommand } from "herdr";

const NOW_KEY = "spotify.now";
const BOUNDS_KEY = "spotify.player";
const POLL_MS = 3000;
const ICONS = "mods/spotify-player/icons";

// tab-separated: state, track, artist. "closed" when Spotify isn't running.
const QUERY = [
  'if application "Spotify" is not running then return "closed"',
  'tell application "Spotify"',
  "set s to player state as string",
  "try",
  "return s & tab & (name of current track) & tab & (artist of current track)",
  "on error",
  "return s",
  "end try",
  "end tell",
];

const COMMANDS = { prev: "previous track", toggle: "playpause", next: "next track" };

export async function spotifyCommand(action) {
  const verb = COMMANDS[action];
  if (!verb) throw new Error(`Unknown Spotify action: ${action}`);
  await exec("osascript", ["-e", `tell application "Spotify" to ${verb}`], { timeout: 5000 });
}

export function parseNow(stdout) {
  const [state = "closed", track = "", artist = ""] = String(stdout ?? "").trim().split("\t");
  return { state, track, artist };
}

export default class SpotifyPlayer extends View {
  init(_props, cx) {
    this.size = null;
    this.now = shared(NOW_KEY) ?? { state: "closed", track: "", artist: "" };
    this.error = null;
    if (checking()) return;
    this.refresh(cx);
    cx.timer.every(POLL_MS, (cx) => {
      if (window()?.visible === false) return;
      this.refresh(cx);
    });
    cx.spawn(async (cx) => {
      for (;;) {
        const cmd = await nextCommand();
        if (!cmd) break;
        // Commands arrive as "next" or "spotify-player.next".
        const action = String(typeof cmd === "string" ? cmd : cmd?.name ?? "").split(".").pop();
        if (action in COMMANDS) this.act(action, cx);
      }
    });
  }

  refresh(cx) {
    cx.spawn(async (cx) => {
      try {
        const r = await exec("osascript", QUERY.flatMap((line) => ["-e", line]), { timeout: 5000 });
        if (r.code !== 0) throw new Error(r.stderr?.trim() || `osascript exited ${r.code}`);
        this.publish(parseNow(r.stdout));
        this.error = null;
      } catch (e) {
        this.error = String(e?.message ?? e);
      }
      cx.notify();
    });
  }

  publish(now) {
    const prev = this.now;
    this.now = now;
    if (prev.state !== now.state || prev.track !== now.track || prev.artist !== now.artist) {
      setShared(NOW_KEY, now);
    }
  }

  act(action, cx) {
    if (action === "toggle" && this.now.state !== "closed") {
      this.now = { ...this.now, state: this.now.state === "playing" ? "paused" : "playing" };
    }
    cx.spawn(async (cx) => {
      try {
        await spotifyCommand(action);
      } catch (e) {
        this.error = String(e?.message ?? e);
      }
      this.refresh(cx);
    });
    cx.notify();
  }

  trackBounds(b) {
    const zoom = Number(settings().zoom) || 1;
    const next = {
      x: Math.round(b.x / zoom),
      y: Math.round(b.y / zoom),
      width: Math.round(b.width / zoom),
      height: Math.round(b.height / zoom),
    };
    const cur = shared(BOUNDS_KEY);
    if (!cur || ["x", "y", "width", "height"].some((k) => cur[k] !== next[k])) {
      setShared(BOUNDS_KEY, next);
    }
  }

  button(id, icon, action, t, size = 14) {
    return div()
      .id(`spotify-${id}`)
      .flex_none()
      .size(24)
      .rounded(12)
      .flex()
      .items_center()
      .justify_center()
      .text_color(t.muted)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => this.act(action, cx))
      .child(svg(`${ICONS}/${icon}.svg`).size(size));
  }

  render() {
    const t = theme();
    const { state, track, artist } = this.now;
    const playing = state === "playing";
    const compact = (this.size?.width ?? 268) < 160;
    const title = state === "closed" ? "Spotify isn't running" : track || "Nothing playing";
    const subtitle = state === "closed" ? "Press play to open it" : artist || state;

    const root = (el) =>
      el
        .id("root")
        .on_size_change((size, cx) => {
          this.size = size;
          cx.notify();
        })
        .on_window_mouse_move((e) => e.bounds && this.trackBounds(e.bounds))
        .size_full()
        .border_t(1)
        .border_color(t.border);

    if (compact) {
      return root(h_flex().items_center().justify_center()).child(
        this.button("toggle", playing ? "pause" : "play", "toggle", t),
      );
    }

    return root(h_flex().items_center().gap(8).px(10).py(6))
      .child(
        svg(`${ICONS}/note.svg`)
          .size(16)
          .flex_none()
          .text_color(playing ? "#1DB954" : t.dim)
          .when(playing, (el) => el.loop("opacity", { from: 0.55, to: 1, period: 1400 })),
      )
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .gap(1)
          .child(div().text_size(11.5).font_semibold().text_color(t.foreground).truncate().child(title))
          .child(
            div()
              .text_size(10.5)
              .text_color(this.error ? t.blocked : t.muted)
              .truncate()
              .child(this.error ? "Can't reach Spotify" : subtitle),
          ),
      )
      .child(
        h_flex()
          .flex_none()
          .gap(1)
          .child(this.button("prev", "prev", "prev", t, 12))
          .child(this.button("toggle", playing ? "pause" : "play", "toggle", t))
          .child(this.button("next", "next", "next", t, 12)),
      );
  }
}
