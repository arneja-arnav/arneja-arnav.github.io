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

Hugo is not installed in this environment — check with `which hugo` before assuming it's available. CI pins `HUGO_VERSION: 0.111.3` (extended) and also installs Dart Sass Embedded, so if the theme's SCSS pipeline needs compiling, both are required.

There is no lint/test suite in this repo.

## Deployment

`.github/workflows/hugo.yaml` builds and deploys to GitHub Pages on every push to `main` (or manual `workflow_dispatch`). It checks out submodules recursively, builds from `portfolio/`, and uploads `portfolio/public` as the Pages artifact. Pushing to `main` is effectively a production deploy — there is no staging environment or preview build.

## Architecture

- **Config**: `portfolio/config.toml` — theme selection, menu, social links, and site params live here. `theme = "hello-friend-ng"`.
- **Content**: `portfolio/content/` — Markdown pages. Currently just the homepage (`_index.md`), an About section, and a placeholder project. Front matter format is inconsistent across files (some TOML `+++`, some YAML `---`) — match whatever the file you're editing already uses.
- **Theme**: `portfolio/themes/hello-friend-ng/` is committed directly as regular files in this repo — it is not a git submodule. Edits to theme layouts/assets happen directly in that directory; there's no upstream sync step.
- **Site-level overrides**: `portfolio/static/main.css` is a site-level static override merged over the theme's static assets by Hugo's cascade — this is the place for small style tweaks without touching the theme itself.
- **Generated output is gitignored**: `portfolio/public/` (build output) and `portfolio/resources/` (Hugo's asset cache) are not committed — CI rebuilds them fresh on every deploy. A local build will create/modify them; they're covered by `.gitignore` so they won't show up as changes to commit.
