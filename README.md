# Aladin Lite Checks

[HiPS distortion at the rim](https://cdeil.github.io/aladin-lite-checks/checks/hips-rim/) compares two Aladin Lite revisions on the same synthetic HiPS sky. It pairs actual browser screenshots with direction-error maps, interactive rim inspection and measurements for all seven projections.

## Run locally

Install [Bun](https://bun.sh/) and use the pinned dependencies.

```sh
bun install --frozen-lockfile
bun run dev
```

Open the loopback address printed by Vite. The current check is at `/checks/hips-rim/`.

```sh
bun run check
bun run test
bun run build
bunx playwright install chromium
bun run test:browser
```

The build produces a static site in `dist/`. Set `ALADIN_CHECKS_BUILD_DIR` to place it elsewhere and use the same setting when previewing or running browser tests. The built site uses relative asset paths and can be served under a prefix. GitHub Pages serves the root of `gh-pages`, which contains the static build from `main`.

## Layout

- [checks/hips-rim/](checks/hips-rim/) contains the interactive check and its [measurement method](checks/hips-rim/method.md).
- [public/checks/hips-rim/captures/](public/checks/hips-rim/captures/) contains the browser screenshots, captured mesh buffers and case metadata.
- [tools/capture/](tools/capture/) contains the commands to reproduce the inputs from the two pinned Aladin Lite revisions.

Add future checks under `checks/<name>/` and their captured inputs under `public/checks/<name>/`. Register each page in the Vite build inputs and link it from the index.
