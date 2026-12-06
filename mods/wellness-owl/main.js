// Wellness Owl: schedules chin-tuck, sitting posture, and movement reminders,
// displays all 3 countdowns in the sidebar, and syncs via shared("wellness.state").

import { View, div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import {
  theme,
  openOverlay,
  exec,
  checking,
  nextCommand,
  shared,
  setShared,
} from "herdr";

const SHARED_KEY = "wellness.state";

const REMINDERS = [
  {
    id: "chin-tuck",
    title: "Chin Tuck Exercise",
    short: "Chin Tuck",
    intervalMs: 25 * 60 * 1000,
    instruction:
      "Gently glide your chin straight back (make a double chin) without tilting your head. Hold 5 seconds × 5 reps.",
  },
  {
    id: "posture",
    title: "Sitting Posture Check",
    short: "Posture Check",
    intervalMs: 35 * 60 * 1000,
    instruction:
      "Feet flat on the floor, lower back supported, shoulders relaxed down and back, top of screen near eye level.",
  },
  {
    id: "move",
    title: "Stand & Move Around",
    short: "Stand & Move",
    intervalMs: 50 * 60 * 1000,
    instruction:
      "Stand up from your chair, roll your shoulders, stretch your chest, and walk around for 1–2 minutes.",
  },
];

function loadState() {
  const s = shared(SHARED_KEY);
  return s && typeof s === "object" && !Array.isArray(s) ? { ...s } : {};
}

function escapeAppleScript(str) {
  return String(str ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\r?\n/g, " ");
}

export default class WellnessOwl extends View {
  init(_props, cx) {
    this.size = null;
    if (checking()) return;

    const state = loadState();
    const now = Date.now();
    const lastDone = { ...(state.lastDone ?? {}) };
    let changed = false;
    for (const r of REMINDERS) {
      if (!lastDone[r.id]) {
        lastDone[r.id] = now;
        changed = true;
      }
    }
    if (changed) {
      setShared(SHARED_KEY, { ...state, lastDone });
    }

    cx.timer.every(30000, (cx) => this.tick(cx));
    this.listenCommands(cx);
  }

  listenCommands(cx) {
    cx.spawn(async (cx) => {
      while (true) {
        const cmd = await nextCommand();
        if (!cmd) break;
        if (cmd.name === "wellness-owl.trigger") {
          this.triggerReminder(REMINDERS[0], cx);
        }
      }
    });
  }

  remainingFor(state, r) {
    const now = Date.now();
    const last = state.lastDone?.[r.id] ?? now;
    const snoozed = state.snoozedUntil?.[r.id] ?? 0;
    return Math.max(last + r.intervalMs, snoozed) - now;
  }

  getNextDue(state) {
    let best = null;
    let bestRemaining = Infinity;
    for (const r of REMINDERS) {
      const remaining = this.remainingFor(state, r);
      if (remaining < bestRemaining) {
        bestRemaining = remaining;
        best = r;
      }
    }
    return { reminder: best, remainingMs: bestRemaining };
  }

  tick(cx) {
    const state = loadState();
    if (state.paused) return;

    const { reminder, remainingMs } = this.getNextDue(state);
    if (reminder && remainingMs <= 0) {
      const lastPrompt = state.lastPromptAt ?? 0;
      if (Date.now() - lastPrompt > 2 * 60 * 1000) {
        this.triggerReminder(reminder, cx);
      }
    }
    cx.notify();
  }

  triggerReminder(reminder, cx) {
    const state = loadState();
    const today = new Date().toISOString().slice(0, 10);
    const todayCount = state.todayDate === today ? (state.todayCount ?? 0) : 0;
    setShared(SHARED_KEY, { ...state, lastPromptAt: Date.now() });

    openOverlay({
      mod: "wellness-prompt",
      kind: "window",
      key: "wellness-prompt",
      width: 430,
      height: 270,
      props: {
        id: reminder.id,
        title: reminder.title,
        instruction: reminder.instruction,
        todayCount,
      },
    });

    cx.spawn(async () => {
      try {
        const title = escapeAppleScript(`Hedwig: ${reminder.title}`);
        const body = escapeAppleScript(reminder.instruction);
        await exec("osascript", [
          "-e",
          `display notification "${body}" with title "${title}" sound name "Glass"`,
        ]);
      } catch (_) {}
    });
  }

  togglePause() {
    const state = loadState();
    setShared(SHARED_KEY, { ...state, paused: !state.paused });
  }

  render() {
    const t = theme();
    const state = loadState();
    const today = new Date().toISOString().slice(0, 10);
    const todayCount = state.todayDate === today ? (state.todayCount ?? 0) : 0;
    const compact = (this.size?.width ?? 268) < 160;

    if (compact) {
      const tip = state.paused
        ? "Wellness Owl paused (click to check now)"
        : REMINDERS.map((r) => `${r.short}: ${Math.max(0, Math.ceil(this.remainingFor(state, r) / 60000))}m`).join(" · ");
      return h_flex()
        .id("root")
        .on_size_change((size, cx) => {
          this.size = size;
          cx.notify();
        })
        .size_full()
        .items_center()
        .justify_center()
        .cursor_pointer()
        .tooltip(tip)
        .on_click((_e, cx) => this.triggerReminder(this.getNextDue(state).reminder ?? REMINDERS[0], cx))
        .child(image("mods/hedwig-toast/hedwig.svg").w(18).h(18));
    }

    return v_flex()
      .id("root")
      .on_size_change((size, cx) => {
        this.size = size;
        cx.notify();
      })
      .size_full()
      .px(10)
      .py(6)
      .gap(4)
      .border_t(1)
      .border_color(t.border)
      .child(
        h_flex()
          .items_center()
          .justify_between()
          .gap(6)
          .child(
            h_flex()
              .gap(6)
              .items_center()
              .child(image("mods/hedwig-toast/hedwig.svg").w(15).h(15).flex_none())
              .child(
                div()
                  .text_size(11)
                  .font_semibold()
                  .text_color(t.accent)
                  .child(`Wellness · ${todayCount} done`),
              ),
          )
          .child(
            div()
              .id("wellness-pause")
              .flex_none()
              .px(5)
              .py(1)
              .rounded(4)
              .bg(t.raised)
              .text_size(10.5)
              .text_color(t.muted)
              .cursor_pointer()
              .hover((s) => s.bg(t.hover).text_color(t.foreground))
              .on_click(() => this.togglePause())
              .child(state.paused ? "Resume" : "Pause"),
          ),
      )
      .children(
        REMINDERS.map((r) => {
          const mins = Math.max(0, Math.ceil(this.remainingFor(state, r) / 60000));
          return h_flex()
            .id(`wellness-row-${r.id}`)
            .px(6)
            .py(2)
            .rounded(5)
            .items_center()
            .justify_between()
            .cursor_pointer()
            .hover((s) => s.bg(t.hover))
            .tooltip(`Click to start ${r.title} now`)
            .on_click((_e, cx) => this.triggerReminder(r, cx))
            .child(
              div()
                .text_size(11.5)
                .text_color(state.paused ? t.dim : t.foreground)
                .child(r.short),
            )
            .child(
              div()
                .text_size(11)
                .text_color(mins === 0 ? t.accent : t.muted)
                .child(state.paused ? "paused" : mins === 0 ? "due" : `${mins}m`),
            );
        }),
      );
  }
}
