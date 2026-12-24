# Herdr Hogwarts Setup

Custom Harry Potter–themed configuration for **Herdr**:

- **Theme** (`themes/hogwarts.json`): Dark night-sky blue palette with antique gold borders and house colors.
- **Layout** (`layouts/hogwarts.json`): Full-width top banner, Deathly Hallows night-sky terminal background (`backgrounds/hallows-sky.svg`), custom sidebar, and Hedwig notifications.
- **Mods**:
  - `hogwarts-banner`: Full-width top bar with Magic Wand, Deathly Hallows, animated running house-elves, cauldron, and blocked-agent jump button.
  - `marauders-side`: Harry Potter character names for agents (`t1` = Harry, others randomized) and magical helpers for sub-agents, with spinning Deathly Hallows and animated lost owl for blocked agents.
  - `hogwarts-tabs`: Tab bar (cloned from Herdr's `tabs`) with a running-elf badge on tabs whose agents have workers running.
  - `hedwig-toast`: Hedwig Owl Post in-app toasts + macOS desktop notifications.
  - `wellness-owl` & `wellness-prompt`: Recurring Chin Tuck (25m), Sitting Posture (35m), and Stand & Move (50m) reminders with a persistent confirmation window.

## Elf Counts

Elf counts refresh every 3 seconds for local agents. Droid sub-agents come from
its task registry. Devin sub-agents come from the **running** count in its current
CLI screen; completed sub-agents do not count. Tool shells under Devin's
in-process ACP host count too, but the host itself and configured stdio MCP
servers do not. Shared-daemon tool processes cannot be attributed to a tab.
Devin screen-format changes may require updating the counter.

Run counter regression tests with `node --test tests/elf-count.test.cjs`.

## Install on Another Mac

```sh
git clone https://github.com/MahmoudHamdyY/herdr-hogwarts.git
cd herdr-hogwarts
./install.sh
```

Then switch to the layout in Herdr (`ctrl-shift-l` or `herdr-app do layout.switch '{"name":"hogwarts"}'`).
