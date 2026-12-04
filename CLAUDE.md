# Notes for AI coding agents

This repository and the `admindoor-blog` npm package are **public**. Anything written here, in a commit message, pull request or issue is public.

- Never use specific or private terms: client names, the names of sites or projects that use this package, or details of their code, config, versions or infrastructure. Don't use real Admindoor project content, IDs or counts either; use the sample payloads in `tests/fixtures/` and `examples/`.
- Write docs, changelog entries, comments and PR descriptions about the package in general terms ("a site using `output: \"export\"`"), never about a particular site.
- Don't commit audits, roadmaps or review notes. Anything describing an unfixed security problem goes through `SECURITY.md`. Internal notes go in `docs/future-tasks.md`, which is gitignored: never force-add it, rename it to an unignored path or remove its ignore rule.
