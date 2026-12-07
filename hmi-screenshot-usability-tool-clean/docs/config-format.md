# Configuration format

The experimenter view exports and imports the study definition as JSON (**导出配置 / 导入配置**).
`examples/demo_config.json` is the configuration of the demo build. Images are referenced by key;
the image data themselves live in `build/data.js` (`BUILTIN_IMAGES`) or are replaced in the browser.

```json
{
  "settings": { "timeout_s": 60, "hit_tolerance_px": 8, "shuffle_within_block": true,
                "rest_s": 30, "feedback_ms": 300, "admin_pass": "1234" },
  "consent_text": "…",
  "assignment": [ { "participant_id": "P01",
                    "blocks": [ {"version": "old", "set": "A"}, {"version": "new", "set": "B"} ] } ],
  "screens": [ {
      "screen_id": "D02", "category": "…", "name": "…",
      "images": { "old": "D02_old", "new": "D02_new" },
      "tasks": {
        "A": { "type": "reading", "prompt": "…",
               "hotspots": { "old": [ {"x": 0.41, "y": 0.58, "w": 0.10, "h": 0.05} ], "new": [ … ] } },
        "B": { … } } } ],
  "practice": [ { "image": "practice_1", "prompt": "…", "hotspots": [ {"x": …, "y": …, "w": …, "h": …} ] } ],
  "preference_screen": "D02"
}
```

- Hotspots are rectangles in coordinates normalised to image width and height (`x`, `y` = top-left
  corner). A task may have several hotspots; a click inside any of them, expanded by
  `hit_tolerance_px` CSS pixels, counts as correct.
- Each block uses all screens once. The two blocks of a participant should differ in both version and
  task set, so that no target is searched twice.
- Participant codes not in `assignment` cycle through the first four rows.
- `task_type` is free text; the demo uses `navigation`, `reading` and `device`.

## Exported data

| File | One row per | Key columns |
| --- | --- | --- |
| participants.csv | session | order, task sets, demographics, preference, duration, completed |
| trials.csv | trial | version, task set, screen, success, completion_ms, first_click_ms, first_click_correct, error_clicks, timeout, interrupted, mouse_path_px, display size |
| tlx.csv | block | six subscales and their mean (rtlx) |
| sus.csv | block | q1–q10 and sus_score |
| events.csv | event | prompt/image onset, pointer samples, clicks, time-out; t_ms relative to image onset, x/y normalised to the image |

Rows with `interrupted = 1` are trials that were aborted (focus loss, reload) and presented again.
