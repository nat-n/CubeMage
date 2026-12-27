# CubeMage analytics

Only [cubemage.natn.io](https://cubemage.natn.io/) loads Plausible. The development site and local sessions send nothing. The app works when either analytics script is unavailable.

## Start with the questions

In Plausible, open **Site settings → Goals → Add goal → Custom event**. Pick the events below or use the bulk option for events Plausible has already received. The [event names](https://plausible.io/docs/custom-event-goals) are case-sensitive. If your plan supports [custom properties](https://plausible.io/docs/custom-props/introduction), filter by a goal before comparing its properties.

| Question | Events in order | What to check |
| --- | --- | --- |
| How much practice happens in AR? | Active Minute | Compare total events by view and activity. Camera and Twin make up AR. |
| Which goals are hard? | Goal Selected → Goal Reached | Check moves, undos, duration, independent and efficiency. Inspect Attempt Abandoned separately. |
| Do visitors actually practise? | First Turn → Ten Turns | Split by input and mode. Auto playback is excluded. |
| Where does AR break down? | AR Opened → AR Requested → AR Started → AR Synced → AR First Turn | Compare Camera and Twin. Check Camera Failed, Scan Conflict and AR Rescan for friction. |
| Does the scanner work? | Scan Opened → Scan Camera Requested → Scan Camera Ready → Scan Completed | Use the Camera source on the last step. Photo and editor paths can skip the camera. |
| Does teaching lead to practice? | Lessons Opened → Lesson Started → Lesson Completed | Compare lessons and modes. Check Quiz Started → Quiz Completed separately. |
| Does the solver deliver a usable route? | Solve Started → Solution Ready → Cube Solved | Check Quick Solve, Solve Stopped and Solve Failed. Compare wait buckets and routes. |
| Is the coach doing the work? | Goal Reached → Continue Training | Compare play and hints. A full solve can also finish a goal. |

Use unique visitors for adoption and ordered funnels where available. Raw totals include repeat sessions and alternative paths. A visitor can go straight to a lesson, resume a session or change mode mid-solve. A completed cube can be a short drill. It does not prove that a visitor independently solved a scrambled physical cube.

## Event catalogue

| Area | Exact names |
| --- | --- |
| Time and attempts | Active Minute, Attempt Abandoned |
| Practice | First Turn, Ten Turns, Scramble, Restart Session, Reset Cube, Goal Reached, Continue Training, Cube Solved |
| Controls | Timer Used, Cube Rotated, Expanded View, Turn Pad Opened, Undo, Redo, Tool Used |
| Coach | Coach Modes Opened, Mode Changed, Goals Opened, Goal Selected, Methods Opened, Method Changed, Hint Requested, Play Move, Auto Started, Auto Paused, Sequence Explored, Piece Traced |
| Lessons | Lessons Opened, Lesson Search, Lesson Opened, Demonstration Completed, Share Link, Lesson Started, Lesson Completed, Random Challenge, Quiz Started, Quiz Completed |
| Review | Review Opened, History Opened, History Restored |
| Solver | Solver Opened, Solve Started, Quick Solve, Solution Ready, Solve Stopped, Solve Retried, Solve Restarted, Solve Failed |
| Scanner | Scan Opened, Scan Camera Requested, Scan Camera Ready, Photo Picker Opened, Manual Entry, Scan Restarted, Scan Completed |
| Camera and scans | Camera Selected, Camera Failed, Mirror Changed, First Face Read, Scan Conflict |
| AR and Twin | AR Opened, AR View Chosen, AR Requested, AR Started, AR Synced, AR First Turn, AR View Changed, Twin Adjusted, AR Preview, AR Exited, AR Interrupted |
| AR corrections | AR Rescan, AR Scan Editor, AR Tracking Lost, AR Recovered, AR Recovery Accepted, AR Turn Retracted, AR Log Turn Opened, AR Manual Turn |
| Settings and installation | Settings Opened, Help Opened, Speed Changed, Setting Changed, Install Clicked, Copy Link Clicked, App Installed |
| Project links | Project Links Opened, GitHub Clicked, Coffee Clicked |

## Reading the numbers

- Events carry `mode`, `view` (3D, Camera or Twin), `display` (Browser or Installed), and the applicable solving `method`. The standalone scanner is part of 3D. A request to start AR includes the intended view.
- First Turn and Ten Turns count committed human inputs, including camera detections and manually logged turns. Undo, redo, cancelled gestures, playback and scramble animations never advance those counters. A later correction does not retract analytics. AR Turn Retracted measures this separately.
- Goal Reached counts each goal once per active practice attempt. Cube Solved counts the first finish by turning. Loading or resetting a solved position never counts. The `play` breakdown distinguishes Manual, Coach and Mixed using turns still in the log. A Manual finish can use hints.
- Lesson events use catalogue names, track and section. Mode Changed includes the previous mode. A shared demonstration is separate from credited practice. Quiz Completed fires on the fifth answer and reports a score out of five. Search reports first use of the field only.
- Solve Started, Solution Ready and Solve Failed count the first of each per attempt, even if a move triggers a new search. Quick Solve distinguishes accepting an existing candidate from requesting a fast search. Wait measures time since the current search began.
- AR Started means video playback began. AR Synced means a six-face scan was accepted. AR First Turn measures the first detected turn after sync. Tracking loss and successful reacquisition each count once per tracker. Pausing by itself does not count as a loss. AR Recovery Accepted means the user chose a replacement scan. Scan Completed includes the separate editor, with the final input path in `source`.
- Duration and wait are grouped into ranges from under a second to 20 minutes or more. Practice duration is measured during active use. See [the measurement notes](pages.md#plausible) for how the app estimates active minutes, counts moves and distinguishes unfinished goals from pauses. Camera errors use coarse categories only.
- Tool Used groups less frequent controls such as recentering, piece location, study playback, scan edits and framing. The `tool` property identifies each one. Repeated controls like Undo, Play Move and Hint Requested count first use per attempt or hint level. App Installed relies on the browser reporting installation. Coffee Clicked measures interest only.

Custom events count toward Plausible usage. The app keeps deduplication in memory. Reloading or restoring an attempt starts a new measurement window. It sends no event stream of individual moves, camera frames, sticker layouts, error messages, device IDs, search strings or stored histories. It adds no user identifiers. [Local tests](../tests/analytics.cjs) use a stub in place of Plausible.
