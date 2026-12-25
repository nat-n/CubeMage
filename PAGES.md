# Public pages and practice metrics

## Build and release

Run `node tools/pages.cjs` after a clean checkout to generate the directories under `dist/learn/`, `dist/algorithms/` and `dist/solver/`, plus the sitemap and robots file. The course and the interactive shell supply all the content. Edit those sources and keep the generated pages out of Git.

Run `node tools/pwa.cjs` after editing the app. It refreshes the generated pages, icons and offline shell fingerprint. The installation downloads only the shell. The lesson picker can still open exercises offline.

Run `node --test --test-concurrency=2 --test-reporter=spec "tests/*.cjs"` before uploading `dist/`. The page test also runs the generator, so an upload from the same working directory includes all pages. A separate build job must run the generator itself. Use a static host that serves directory index files.

For production, check a lesson by pasting its URL in a fresh tab, verify the canonical link, then check `https://cubemage.natn.io/sitemap.xml`. Use the verified domain or URL-prefix property in Google Search Console for sitemap submission. Keep verification and indexing on the production domain.

## Plausible

Only `cubemage.natn.io` loads Plausible. The analytics test uses a stub to verify the production path without making requests. Configure custom events in Plausible with their exact names from `dist/analytics.js`, `dist/app.js`, `dist/learn.js`, `dist/book.js`, `dist/ar.js` and `dist/solve.js`.

| Question | Events and breakdowns |
| --- | --- |
| What do people try? | Compare Lesson Opened, Lesson Started and Lesson Completed by track, section and lesson. Check Mode Changed by previous and mode. |
| How much time goes to AR? | Use total Active Minute events by view. Combine Camera and Twin, then divide by the total for all views. Filter activity to Practice for hands-on time, or include Scanning and Playback. |
| How often do people succeed independently? | Filter Goal Reached, Cube Solved and Lesson Completed by independent, mode, play, hints and coachMoves. These events can describe the same turn. Count them separately. |
| Which steps take effort? | Break down duration, moves, undos, hintCount and efficiency by goal and mode. Efficiency compares net turns with the coach's route from the same starting position. |
| Where do people stop? | Attempt Abandoned covers an engaged, unfinished goal replaced by another goal, a new session or a restored puzzle. Closing a tab may be temporary and is excluded. |
| Where does camera use break down? | Compare AR Requested, AR Started, AR Synced, AR First Turn, AR Tracking Lost, AR Recovered and Camera Failed. Inspect Scan Conflict and Scan Completed for the separate scanner. |

Active Minute is a sampled estimate. A random starting offset gives short visits a proportional chance of counting. The offset carries across mode and view changes. Timing stops in background tabs, during pauses and after 60 seconds without activity, except during playback. Duration is bucketed and reflects measured time in the current document. Move counts are exact through 10 and grouped thereafter. Independent means all counted turns were unaided in Challenge or Assess, with no hints requested. A lesson page demonstration emits Demonstration Completed without awarding lesson credit.

Personal puzzle titles, sticker states, move sequences, search text, camera frames and identifiers are excluded from custom properties. No persistent analytics identifier is created by the app.
