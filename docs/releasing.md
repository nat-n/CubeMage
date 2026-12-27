# Releasing CubeMage

The [development site](https://turnwise-cube-lab.nat-n.chatgpt.site/) is where changes are tried out. The GitHub repository keeps release snapshots. The production address is [cubemage.natn.io](https://cubemage.natn.io/).

## Sync a release

Request **sync to GitHub** in the CubeMage project when a version is ready. Include a version number if you want to release an earlier build. The initial import went onto the empty default branch. Use a pull request for subsequent releases.

1. Find the last imported development commit using the [revision lookup](#source-revision) below. Identify the saved site version and source commit for the new release. Skip the sync if the revisions match.
2. Compare the two source commits for the paths in the table below. Include removals, asset changes and licence notices. Check the corresponding GitHub paths for independent edits and reconcile those edits before replacing anything.
3. Create a release branch from the current `main`. Copy the changed files to their GitHub destinations. Keep the workflow, npm files, README, licence, [branding notice](../branding.md), [analytics guide](analytics.md) and these release instructions in GitHub. Leave out hosting metadata, local recordings, dependencies and credentials.
4. Run `npm ci` and `npm test` on Node 24. The pretest script runs `npm run build` to generate the public routes, sitemap and robots file before the same `dist/` directory goes to Pages. The camera replay that requires a local clip is optional. If the offline list is stale, regenerate it with `npm run pwa` in the development source and include the corrected snapshot. The deployed `dist/` should match the tested one.
5. Open a PR describing the user-visible changes, development version, tests and any remaining device checks. Once the review and checks pass, include the new source revision in the final commit on `main`.

### Source revision

End the squash or merge commit message on `main` with a blank line followed by a `Source-Revision` trailer. Use the full development commit ID, as in this example from version 47.

```text
Source-Revision: 98d9e164d3a3fcafb97bb996c699f4b35b00d1a5
```

Omit the trailer from unrelated commits. To find the last imported revision, run the following in a clone with full history.

```sh
git fetch origin
git log --first-parent --format='%(trailers:key=Source-Revision,valueonly)' origin/main |
  grep -m1 -E '^[0-9a-f]{40}$'
```

When reading GitHub directly, start at `main` and follow each commit’s first parent until you find the latest `Source-Revision` trailer.

### Sync paths

| Development source | GitHub destination |
| --- | --- |
| `dist/`, `tests/`, `tools/` | Same paths |
| `AR.md` | [`docs/ar.md`](ar.md) |
| `SOLVER.md` | [`docs/solver.md`](solver.md) |
| `PAGES.md` | [`docs/pages.md`](pages.md) |

Keep the guides under `docs/` with lowercase names when syncing. Resolve links from each guide’s new location.

### Rollback and retries

To roll back, revert the release PR and put the restored development revision in the revert commit’s `Source-Revision` trailer. To retry a deployment without changing code, run the Pages workflow on `main` from the Actions tab.

## GitHub Pages

Only `dist/` is published. GitHub Actions runs the tests on pull requests and deploys successful builds of `main`. The Pages deployment job uses GitHub's temporary credentials. It needs no personal access token.

For initial setup, choose **GitHub Actions** as the source in [Settings → Pages](https://github.com/nat-n/CubeMage/settings/pages). Set the custom domain to `cubemage.natn.io`. At the DNS provider, point the `cubemage` CNAME to `nat-n.github.io.` and enable **Enforce HTTPS** once the certificate is available. A custom Actions deployment uses the domain from the repository settings.

## Smoke checks

- Check that [a direct lesson link](https://cubemage.natn.io/algorithms/oll/27-sune/) and the [sitemap](https://cubemage.natn.io/sitemap.xml) are available.
- Open the published URL on desktop and mobile. Turn a layer, undo it and load a lesson.
- Start the camera over HTTPS. Check the scan, the switch to Twin and the camera direction in Angle.
- Check **Settings → Ready offline**, then reload offline and try a virtual solve. The installed shortcut should reopen the same site.
- Exercise the project path locally by serving a directory containing `CubeMage/` with the contents of `dist/`. Both that path and a domain root should work. Once the custom domain is active the standard Pages URL may redirect.

Camera access, progress, installation and offline storage are local to the browser origin. Users moving from the development site should open the production address and install it separately.
