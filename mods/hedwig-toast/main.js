// Hedwig Owl Post notifications: renders in-app parchment cards and
// forwards alerts to macOS desktop notifications.

import { View, div, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, run, theme, exec, checking } from "herdr";

const LEVEL_COLOR = {
  error: "blocked",
  warning: "working",
  success: "done",
  info: "accent",
};

function escapeAppleScript(str) {
  return String(str ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\r?\n/g, " ");
}

export default class HedwigToast extends View {
  init(initialProps, cx) {
    this.copied = false;
    if (checking()) return;

    const p = initialProps ?? props() ?? {};
    const title = escapeAppleScript(p.title || "Hedwig Post");
    const body = escapeAppleScript(p.body || "");
    if (title || body) {
      cx.spawn(async () => {
        try {
          const script = `display notification "${body}" with title "🦉 Hedwig: ${title}"`;
          await exec("osascript", ["-e", script]);
        } catch (_) {
          // Ignore if osascript fails
        }
      });
    }
  }

  render() {
    const t = theme();
    const p = props() ?? {};
    const login = /^([a-z0-9][a-z0-9_.-]{0,31}) needs login; run hc machine login \1$/.exec(p.body ?? "");
    const command = login ? `hc machine login ${login[1]}` : null;
    const accentColor = t[LEVEL_COLOR[p.level] ?? "accent"];

    const text = (value) =>
      p.fitHeight
        ? div().child(value)
        : div().truncate().child(typeof value === "string" ? value.split("\n", 1)[0] : value);

    return h_flex()
      .id("hedwig-toast")
      .when(p.fitHeight, (el) => el.w_full().min_h(74).flex_none().py(12))
      .when(!p.fitHeight, (el) => el.size_full())
      .px(16)
      .gap(12)
      .items_center()
      .bg(t.popover)
      .border(1)
      .border_color(accentColor)
      .rounded(10)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_click(() => {
        if (p.action?.name) run(p.action.name, p.action.args ?? {});
        closeOverlay(p.overlay);
      })
      .child(
        image("mods/hedwig-toast/hedwig.svg")
          .w(32)
          .h(32)
          .flex_none(),
      )
      .child(
        v_flex()
          .flex_1()
          .overflow_hidden()
          .gap(2)
          .child(
            h_flex()
              .gap(6)
              .items_center()
              .child(div().size(7).rounded(4).flex_none().bg(accentColor))
              .child(
                text(login ? `${login[1]} needs a login: run` : p.title ?? "Hedwig Post")
                  .font_semibold()
                  .text_size(13)
                  .text_color(t.foreground),
              ),
          )
          .when(!login && Boolean(p.body), (el) =>
            el.child(text(p.body).text_size(12).text_color(t.muted)),
          )
          .when(Boolean(login), (el) =>
            el.child(
              h_flex()
                .gap(8)
                .items_center()
                .child(
                  div()
                    .flex_1()
                    .min_w(0)
                    .truncate()
                    .tooltip(command)
                    .text_size(12)
                    .text_color(t.muted)
                    .child(command),
                )
                .child(
                  div()
                    .id("toast-login-copy")
                    .flex_none()
                    .px(6)
                    .py(3)
                    .rounded(4)
                    .bg(t.raised)
                    .text_size(12)
                    .text_color(t.foreground)
                    .cursor_pointer()
                    .hover((s) => s.bg(t.hover))
                    .on_click((_e, cx) => {
                      cx.stop_propagation();
                      cx.write_to_clipboard(command);
                      this.copied = true;
                      cx.notify();
                    })
                    .child(this.copied ? "Copied" : "Copy"),
                ),
            ),
          ),
      );
  }
}
