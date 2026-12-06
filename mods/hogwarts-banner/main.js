// Full-width Hogwarts top banner: displays the Castle, live wizard & house-elf
// counts, and animated running elves + magical graphics when agents are active.

import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, terminals, theme, run, window } from "herdr";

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

export default class HogwartsBanner extends View {
  render() {
    const t = theme();
    const w = window();
    const hasMacLights = w && w.buttons === false && !w.fullscreen;

    const allAgents = agents();
    const allTerminals = terminals();
    const liveHelpers = allTerminals.filter((k) => k.parent && k.state === "live");

    const working = allAgents.filter((a) => a.status === "working");
    const blocked = allAgents.filter((a) => a.status === "blocked");
    const done = allAgents.filter((a) => a.status === "done");
    const activeCount = working.length + liveHelpers.filter((k) => k.status === "working").length;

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
                  .when(liveHelpers.length > 0, (el) =>
                    el.child(
                      pill(
                        `${liveHelpers.length} ${liveHelpers.length === 1 ? "Elf" : "Elves"}`,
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
                  .when(liveHelpers.length > 0, (row) =>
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
