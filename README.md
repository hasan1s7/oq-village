# OQ Village — shared edition (build 19)

A static, original pixel-art command village: halls and keepers, case mines, evidence ore, receipts, 2D/3D modes, music, a Lithuanian learning lab, and model-assisted workflows.

**Shared server edition:** see [SHARED.md](SHARED.md) for authentication, durable state, task queue, deployment, and API setup. The static edition below remains usable for offline/manual handoff.

## Start in 30 seconds

From the repository root:

```sh
python -m http.server 8000
```

Open http://localhost:8000/. Do not double-click index.html: the seed is loaded over HTTP. No build, API key, npm install, database, or paid host is required for the manual collaboration edition.

- **Handoff**: export a private JSON state backup or restore your own trusted backup. Restore replaces local data and requires confirmation.
- Open a case and choose **Ask about this case**. On ordinary hosting, generate a hall-specific prompt, copy it to ChatGPT or Claude, and paste a reviewed response into **File as external draft**. Apply accepted conclusions through the case board, preserving evidence labels.
- The original Claude runtime adapter is still present. A regular static host cannot provide its sample, database or dictation services. If available in an embedded runtime, that runtime remains a distinct store.
- Browser-local mode works without model calls or API fees. State is not synced; clearing browser data or switching origins loses access to the browser-local copy. Export backups. Use one editing tab at a time. Another tab's changed state is detected at write time, but this is not a transactional multi-user database.
- Live autopilot is disabled without an actual model adapter; a fresh owner click is required even where a model is available.

## Free hosting + shared source

1. Review this source before making it public. This edition contains four synthetic cases and an anonymized demo learner rather than the supplied personal cases. It retains OQ's named halls/roster/project references; do not publish them without reviewing them.
2. Create a GitHub repository (suggested name: `oq-village`). Upload **contents** of this directory, so `index.html`, `js/`, and `seed/` are at the repository root. Include the hidden `.github/` directory and `.nojekyll`.
3. For a public demo: Settings → Pages → Deploy from a branch → main → /(root). The anticipated address is `https://<username>.github.io/oq-village/` (not a provisioned URL). GitHub Free Pages requires a public repository. Never publish private state or secrets there.
4. This public Git repository is the shared source of truth for code only. Keep every operational snapshot and secret private. Authorize each assistant's GitHub integration/development environment for that repository; the hosted page alone grants no write access. If you publish a demo from a separate public repository, copy only reviewed source and synthetic seed. Never copy private files or history.
5. Both assistants work on separate branches and submit pull requests. Review their diffs and tests, merge one at a time. See AGENTS.md / CLAUDE.md.
6. For operational case work, use a private Git repository or private file sharing for the owner-reviewed backup, or give the exact same snapshot to both assistants. Do not place private backups in the public site repo. Both assistants return proposals, not changed backups. The owner applies changes or adjudicates conflicts, then exports a new version. This is deliberate manual coordination, not live shared state.

GitHub Pages: https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages
Deployment: https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-a-github-pages-site

## Migrate original case fixtures (private only)

The supplied archive is unchanged. To migrate its original `seed/cases.json`, extract that JSON privately, then run:

```sh
python tools/seed_to_backup.py /private/path/cases.json /private/path/oq-village-private-backup.json
```

Use Handoff → Restore your own backup. This replaces all local collections; export existing state first. Original supplied fixtures are still fixtures and do not become observed evidence. The archive did not include live Claude database records; those can only be exported from the actual runtime if accessible.

## Tests

```sh
node --test tests/*.test.cjs
for f in js/*.js; do node --check "$f"; done
python -m pip install playwright
python -m playwright install chromium
python tests/smoke.py
```

GitHub CI runs the syntax checks, Node tests and browser smoke test. This delivery passed the Node tests and syntax checks locally. The browser smoke test was authored but could not execute in the supplied environment because Chromium was absent. External fonts and the optional Three.js CDN still need network access; no browser key or secret is bundled. No live provider, cloud storage, deployment, or Claude access has been verified.

See REVIEW.md for assessment and priorities.
