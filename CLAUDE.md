# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A personal portfolio site (Arnavdeep Singh Arneja) built with Hugo, hosted on GitHub Pages at `arneja-arnav.github.io`. The Hugo project root is `portfolio/`, not the repo root.

## Commands

All Hugo commands must be run from `portfolio/`, not the repo root.

```bash
cd portfolio

# Local dev server with live reload (http://localhost:1313)
hugo server -D

# Production build (mirrors the CI build in .github/workflows/hugo.yaml)
hugo --gc --minify --baseURL "https://arneja-arnav.github.io/"

# New content page
hugo new content/<section>/<name>.md
```

Hugo 0.111.3 extended is installed on PATH (`~/.local/bin/hugo`), matching the version CI pins (`HUGO_VERSION: 0.111.3`, extended). CI also installs Dart Sass Embedded, which the theme's SCSS pipeline may need.

There is no lint/test suite in this repo.

## Deployment

`.github/workflows/hugo.yaml` builds and deploys to GitHub Pages on every push to `main` (or manual `workflow_dispatch`). It checks out submodules recursively, builds from `portfolio/`, and uploads `portfolio/public` as the Pages artifact. Pushing to `main` is effectively a production deploy — there is no staging environment or preview build.

## Architecture

- **Config**: `portfolio/config.toml` — theme selection, menu, social links, and site params live here. `theme = "hello-friend-ng"`.
- **Content**: `portfolio/content/` — Markdown pages. Currently just the homepage (`_index.md`), an About section, and projects (one real, one draft placeholder). Front matter format is inconsistent across files (some TOML `+++`, some YAML `---`) — match whatever the file you're editing already uses.
- **Theme**: `portfolio/themes/hello-friend-ng/` is committed directly as regular files in this repo — it is not a git submodule. Edits to theme layouts/assets happen directly in that directory; there's no upstream sync step.
- **Styling**: "Rail" style: a light, quiet page with Inter and JetBrains Mono labels, a left section rail on wide screens, and light and dark modes. Colour tokens (CSS variables) and all rules live in the theme's `assets/scss/_rail.scss`; the page wording for the home sections is in `portfolio/data/home.yaml`. There is no site-level `static/main.css`. Inter and JetBrains Mono are bundled in the theme `static/fonts/` with their licence files.
- **Generated output is gitignored**: `portfolio/public/` (build output) and `portfolio/resources/` (Hugo's asset cache) are not committed — CI rebuilds them fresh on every deploy. A local build will create/modify them; they're covered by `.gitignore` so they won't show up as changes to commit.
