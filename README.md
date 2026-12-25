# CubeMage

Learn to solve a 3×3 cube with a coach that follows your moves, with different coaching modes, using a virtual cube or your own cube via Augmented Reality.

[**Open CubeMage**](https://cubemage.natn.io/)

[![CubeMage showing the next clockwise turn on a 3×3 cube alongside the coach’s white cross instructions](docs/cubemage-practice.jpg)](https://cubemage.natn.io/)

Practise on the virtual cube, or scan a physical cube with your camera. **AR** mode overlays hints over live video. **Twin** mode shows the state of your physical cube on the virtual cube.

**Guide** explains the current goal. **Demonstrate** walks through a teaching sequence. **Solve** looks for a shortest solution, with **Quick solve** available when you want to start turning sooner.

## Run locally

The complete web app lives in `dist/`. Serve that directory directly. There is no server component, build step or runtime package install.

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Open [localhost:8000](http://localhost:8000/). Camera access and service workers require localhost or HTTPS. To test on a phone, use a trusted HTTPS origin. Allow camera access only when you want to scan or track a cube.

## Development

Use Node.js 24 and npm for the test suite and release tools.

```sh
npm ci
npm test
```

After editing the app, run `npm run pwa` to refresh the launcher icons and offline file list. Commit the generated files with the changes. Run a single check with `node tests/pwa.cjs` or `node tests/twin.cjs`.

- [Camera tracking and Twin](AR.md) covers the perception pipeline, test scenes and optional local video replays.
- [Solver](SOLVER.md) explains optimal search, the fast alternative and benchmarks.
- [Releases](RELEASING.md) describes the source sync, GitHub Pages and deployment checks.

## Data and offline use

Only [cubemage.natn.io](https://cubemage.natn.io/) loads [Plausible](https://plausible.io/) for pageviews and [interaction metrics](ANALYTICS.md). These include control use, scan and solver outcomes, and practice milestones. Preview and local sessions skip the tracker. Events exclude images, camera identifiers, cube states, move sequences and search text.

Camera frames are processed in the browser. Practice history, lesson progress and settings stay in local storage. The solver can cache its search table in IndexedDB. The service worker caches the app's static assets. Check **Settings → Ready offline** before disconnecting.

Opening a different domain gives you separate browser storage. Switching domains does not migrate existing practice history or installed shortcuts.

Bundled third-party code, icons and fonts ship with their licence notices in [dist/vendor](dist/vendor/).
