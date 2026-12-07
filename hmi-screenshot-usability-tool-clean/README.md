# HMI screenshot usability tool (single-file, offline)

A browser tool for screenshot-based usability tests of process-control displays, such as the
digital control system (DCS) displays of nuclear power plants. It is one HTML file: it runs offline,
needs no server or installation, and suits restricted plant and laboratory networks.

**Try it online:** https://crystalxy123.github.io/hmi-screenshot-usability-tool/ (GitHub Pages), or download [`index.html`](index.html) and open it
in a current desktop browser (Chrome recommended). Experimenter passcode: `1234`.

The built-in screens are **fictional demonstration displays**. They contain no real plant content.

中文说明见 [README.zh-CN.md](README.zh-CN.md)。界面目前为中文。

## What it does

- Shows a text prompt, then a display screenshot; the participant clicks the named target.
- Records success, completion time, first-click time and accuracy, error clicks, pointer path and
  pointer samples every 50 ms, from image onset (`performance.now()` and pointer-event time stamps).
- Two display versions (e.g. original vs. redesigned) × two parallel task sets (A/B), counterbalanced
  block order, seeded shuffling within blocks.
- After each block: raw NASA-TLX (six 0–100 sliders) and the System Usability Scale; at the end a
  seven-point preference rating.
- Experimenter view: participant list, stimulus replacement, visual hotspot editor with a click test,
  settings, descriptive results, and one-click export.
- Data are stored in the browser (IndexedDB) after every trial; an interrupted session can be resumed.
- Export: one ZIP with `participants.csv`, `trials.csv`, `tlx.csv`, `sus.csv`, `events.csv`
  (UTF-8 with BOM, opens in Excel) and a complete JSON backup.

## Running your own study

1. Open `index.html`, enter the passcode, and go to **刺激材料** (stimuli): replace each demo image
   with your own screenshots (original and redesigned version of each screen).
2. In **任务与热区** (tasks and hotspots): write the prompt for set A and set B of every screen and drag
   a rectangle over the correct target on each version. Use **测试点击** (test click) to check hits.
3. In **实验设置** (settings): time-out, hit tolerance, rest, consent text, passcode, and the
   participant assignment table.
4. Export the configuration (**导出配置**) as a backup. A configuration with a different number of
   screens can be imported with **导入配置**; see [`examples/demo_config.json`](examples/demo_config.json)
   and [`docs/config-format.md`](docs/config-format.md).
5. Run all sessions on the same computer and browser profile, and export the data after each participant.

Each build keeps its data in its own browser storage (set with `--db-name` when building), so a
study build and the demo build opened in the same browser do not see each other's data.
Images replaced in the browser are kept in that browser only. To ship a study as a single file,
put your images and configuration into `build/data.js` and rebuild (below).

## Building from source

```
pip install pillow
python src/make_demo_stimuli.py      # writes build/data.js (demo screens + default config)
python src/build.py                  # bundles src/ and build/data.js into index.html
```

## Timing

Timing starts at the first animation frame after the image is inserted and stops at the pointer-down
event of the correct click. In scripted bench tests, clicks issued 1000 ms after onset were recorded
as about 1020 ms. Timing has not been validated against a photodiode or hardware clock.

## Citation

If you use the tool, please cite the accompanying article (Nuclear Engineering and Technology,
in review) and this repository; see [`CITATION.cff`](CITATION.cff). An exemplar dataset collected
with the tool is available at https://doi.org/10.5281/zenodo.24913414.

## Licence

MIT, see [LICENSE](LICENSE).
