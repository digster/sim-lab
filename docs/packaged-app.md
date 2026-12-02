# The packaged app

`scripts/package.sh` builds the app with the Tauri CLI (`@tauri-apps/cli`, a dev dependency of `app/ui`, run from `app/shell` where it finds `tauri.conf.json`):

- `target/release/bundle/macos/Sim Lab.app`
- `target/release/bundle/dmg/Sim Lab_<version>_<arch>.dmg` (the app and an Applications link)

The CLI builds the interface first (`build.beforeBuildCommand`), builds the release binary with the interface inside it, and bundles it with the icons in `app/shell/icons` (made from `icon.png` with `tauri icon`, keeping only the Mac sizes). It signs ad hoc (`bundle.macOS.signingIdentity: "-"`) and skips notarization. The app reads its library from this checkout's `experiments/` folder (the path is compiled in), so it is for the Mac it was built on.

## Automated check

```bash
scripts/package.sh --smoke
```

builds the bundles, opens the app through LaunchServices the way Finder does (`open -n`, so the app gets the minimal environment a Finder launch gets, not the terminal's), runs the smoke check inside it and prints each result. Because it is a LaunchServices launch, it covers what most often breaks in a packaged app:

- the interface loads from inside the binary (stop the Vite dev server first to be sure: a binary built without it would quietly load from a running dev server);
- `cargo`, `uv` and `ffmpeg` are found through the login shell's `PATH` (the seeds build, recording and video output work);
- the native output pane lines up with the page (geometry and pixels), in one pane and in a comparison;
- editing, captures, keys, web and TypeScript sketches, video output, native programs.

## Manual checklist

What the automated check cannot see. Run through it after changes to packaging, the window, or process handling.

1. **Finder launch.** Double-click `Sim Lab.app` in Finder. The Dock shows the Sim Lab icon, the menu bar says "Sim Lab", the window opens at 1440 × 900 on a dark background with no white flash.
2. **Gallery.** All seven experiment cards show their cover thumbnails; search and tags work.
3. **A native program from Finder.** Open Game-Style Water: the console shows `$ cargo build --release`, then it runs. (If it says `cargo` is not installed, the login shell's `PATH` was not found: see LEARNINGS.md, "Apps started from Finder have a minimal PATH".)
4. **Quit while a program runs.** With FFT Ocean running, quit with ⌘Q. Then `pgrep -fl main.py` in a terminal prints nothing: the program's whole process group was stopped.
5. **Show in Finder.** Save a snapshot; the notice's **Show in Finder** reveals it in `~/Pictures/Sim Lab`.
6. **Window behaviour.** Resize the window, enter and leave full screen, move it to another display: the output pane stays aligned and sharp (no stretched or offset native layer).
7. **Second launch.** Opening the app again focuses the running one rather than starting a second copy (LaunchServices' default for a bundle).

## Limits

- Ad-hoc signed: it runs on the Mac that built it. Another Mac would need a Developer ID signature and notarization: set `bundle.macOS.signingIdentity` to the identity and provide the `APPLE_*` variables the CLI asks for.
- The library path is compiled in. To point a Finder-launched app elsewhere, set `SIMLAB_EXPERIMENTS` for GUI apps (`launchctl setenv SIMLAB_EXPERIMENTS /path`) or open it with `open --env SIMLAB_EXPERIMENTS=/path "Sim Lab.app"`.
