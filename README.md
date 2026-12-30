# Herdr Hogwarts Setup

Custom Harry Potter–themed configuration for **Herdr**:

- **Theme** (`themes/hogwarts.json`): Dark night-sky blue palette with antique gold borders and house colors.
- **Layout** (`layouts/hogwarts.json`): Full-width top banner, Deathly Hallows night-sky terminal background (`backgrounds/hallows-sky.svg`), custom sidebar, and Hedwig notifications.
- **Mods**:
  - `hogwarts-banner`: Full-width top bar with Magic Wand, Deathly Hallows, animated running house-elves, cauldron, and blocked-agent jump button.
  - `marauders-side`: Harry Potter character names for agents (`t1` = Harry, others randomized) and magical helpers for sub-agents, with spinning Deathly Hallows and animated lost owl for blocked agents.
  - `hogwarts-pane`: Pane header (cloned from Herdr's `pane`) that also reports each pane's top border so the puppy can stand on it.
  - `hogwarts-tabs`: Tab bar (cloned from Herdr's `tabs`) with a running-elf badge on tabs whose agents have workers running.
  - `hedwig-toast`: Hedwig Owl Post in-app toasts + macOS desktop notifications.
  - `wellness-owl` & `wellness-prompt`: Recurring Chin Tuck (25m), Sitting Posture (35m), and Stand & Move (50m) reminders with a persistent confirmation window.
  - `spotify-player`: Sidebar now-playing strip (track, artist) with previous / play-pause / next, driven by AppleScript (macOS asks once to let Herdr control Spotify). Also in the command palette.
  - `golden-pup`: Horus, a golden retriever puppy that walks and runs along pane borders, jumps between panes, naps in the Spaces list, hangs out on top of the Spotify player, plays with a ball, and shows hearts when clicked. Settings > Look > Puppy picks **Away**, **Good boy** (no pranks), **Mischief** (default: while music is playing, now and then jumps onto the player and pauses, skips or goes back a song, at most every 4 minutes) or **Chaos** (pranks often). Click **Horus's bed** under the player (or run *Horus: Go to Bed / Wake Up* from the palette) for focus time: he goes to bed and stays there, sleeping or sitting up, until you click it again.

## Puppy

The controller lives in the thin strip under the terminals (`work-bottom`); the puppy is a small frameless Herdr window it moves around. It only stands on lines: the bottom of the terminals, each pane's top border (reported by `hogwarts-pane` headers once the pointer moves), the Spaces list, the top of the Spotify player and his bed. It walks along a line and jumps in an arc to reach another. While moving, its window covers its path, so clicks there briefly land on the puppy instead of the terminal. Run the puppy logic tests with `node --test tests/golden-pup.test.cjs`.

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
