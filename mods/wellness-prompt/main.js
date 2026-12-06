// Persistent posture/exercise confirmation window.
// Uses shared("wellness.state") / setShared so wellness-owl sees confirmations immediately.

import { View, div, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, theme, shared, setShared } from "herdr";

const SHARED_KEY = "wellness.state";

function loadState() {
  const s = shared(SHARED_KEY);
  return s && typeof s === "object" && !Array.isArray(s) ? { ...s } : {};
}

export default class WellnessPrompt extends View {
  confirm(p) {
    const state = loadState();
    const now = Date.now();
    const today = new Date().toISOString().slice(0, 10);
    const count = state.todayDate === today ? (state.todayCount ?? 0) + 1 : 1;

    const nextLastDone = { ...(state.lastDone ?? {}) };
    if (p.id) nextLastDone[p.id] = now;

    const nextSnoozed = { ...(state.snoozedUntil ?? {}) };
    if (p.id) delete nextSnoozed[p.id];

    setShared(SHARED_KEY, {
      ...state,
      todayDate: today,
      todayCount: count,
      activePrompt: null,
      lastDone: nextLastDone,
      snoozedUntil: nextSnoozed,
    });
    closeOverlay(p.overlay);
  }

  snooze(p) {
    const state = loadState();
    const nextSnoozed = { ...(state.snoozedUntil ?? {}) };
    if (p.id) nextSnoozed[p.id] = Date.now() + 5 * 60 * 1000;

    setShared(SHARED_KEY, {
      ...state,
      activePrompt: null,
      snoozedUntil: nextSnoozed,
    });
    closeOverlay(p.overlay);
  }

  render() {
    const t = theme();
    const p = props() ?? {};
    const state = loadState();
    const today = new Date().toISOString().slice(0, 10);
    const count = state.todayDate === today ? (state.todayCount ?? 0) : (p.todayCount ?? 0);
    const title = p.title ?? "Posture & Movement Check";
    const instruction =
      p.instruction ??
      "Pull your chin gently back, relax your shoulders, and check your sitting posture.";

    return v_flex()
      .id("wellness-prompt")
      .size_full()
      .bg(t.popover)
      .border(1)
      .border_color(t.accent)
      .rounded(12)
      .p(20)
      .justify_between()
      .gap(14)
      .child(
        h_flex()
          .gap(12)
          .items_center()
          .child(image("mods/hedwig-toast/hedwig.svg").w(40).h(40).flex_none())
          .child(
            v_flex()
              .flex_1()
              .gap(2)
              .child(
                div()
                  .text_size(11)
                  .font_semibold()
                  .text_color(t.accent)
                  .child("HEDWIG WELLNESS OWL"),
              )
              .child(
                div()
                  .text_size(16)
                  .font_semibold()
                  .text_color(t.foreground)
                  .child(title),
              ),
          ),
      )
      .child(
        div()
          .p(12)
          .rounded(8)
          .bg(t.surface)
          .border(1)
          .border_color(t.border)
          .text_size(13)
          .text_color(t.foreground)
          .child(instruction),
      )
      .child(
        h_flex()
          .items_center()
          .justify_between()
          .gap(10)
          .child(
            div()
              .text_size(12)
              .text_color(t.muted)
              .child(`Completed today: ${count}`),
          )
          .child(
            h_flex()
              .gap(8)
              .items_center()
              .child(
                div()
                  .id("wellness-snooze")
                  .px(12)
                  .py(7)
                  .rounded(6)
                  .bg(t.raised)
                  .border(1)
                  .border_color(t.border)
                  .text_size(12)
                  .text_color(t.muted)
                  .cursor_pointer()
                  .hover((s) => s.bg(t.hover).text_color(t.foreground))
                  .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
                  .on_click(() => this.snooze(p))
                  .child("Snooze 5m"),
              )
              .child(
                div()
                  .id("wellness-confirm")
                  .px(14)
                  .py(7)
                  .rounded(6)
                  .bg(t.accent)
                  .text_size(12)
                  .font_semibold()
                  .text_color(t.accent_foreground)
                  .cursor_pointer()
                  .hover((s) => s.opacity(0.9))
                  .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
                  .on_click(() => this.confirm(p))
                  .child("I Did It!"),
              ),
          ),
      );
  }
}
