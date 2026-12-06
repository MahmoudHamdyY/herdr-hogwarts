# Herdr Hogwarts Setup

Custom Harry Potter–themed configuration for **Herdr**:

- **Theme** (`themes/hogwarts.json`): Dark night-sky blue palette with antique gold borders and house colors.
- **Layout** (`layouts/hogwarts.json`): Full-width top banner, Deathly Hallows night-sky terminal background (`backgrounds/hallows-sky.svg`), custom sidebar, and Hedwig notifications.
- **Mods**:
  - `hogwarts-banner`: Full-width top bar with Magic Wand, Deathly Hallows, animated running house-elves, cauldron, and blocked-agent jump button.
  - `marauders-side`: Harry Potter character names for agents (`t1` = Harry, others randomized) and magical helpers for sub-agents, with spinning Deathly Hallows and animated lost owl for blocked agents.
  - `hedwig-toast`: Hedwig Owl Post in-app toasts + macOS desktop notifications.
  - `wellness-owl` & `wellness-prompt`: Recurring Chin Tuck (25m), Sitting Posture (35m), and Stand & Move (50m) reminders with a persistent confirmation window.

## Install on Another Mac

```sh
git clone https://github.com/MahmoudHamdyY/herdr-hogwarts.git
cd herdr-hogwarts
./install.sh
```

Then switch to the layout in Herdr (`ctrl-shift-l` or `herdr-app do layout.switch '{"name":"hogwarts"}'`).
