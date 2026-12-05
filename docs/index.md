---
layout: home

hero:
  name: "Pickier"
  text: "Format, lint, and more in a fraction of seconds."
  tagline: "Fast CLI for consistent codebases."
  image: /images/logo-white.png
  actions:
    - theme: brand
      text: Get Started
      link: /intro
    - theme: alt
      text: Benchmarks
      link: /features/benchmarks
    - theme: alt
      text: View on GitHub
      link: https://github.com/pickier/pickier

features:
  - title: Native Zig + Bun Speed
    details: Lints 322 TypeScript files in 48.7 ms (faster than oxlint and 33.7x faster than ESLint) with 56 native Zig rule IDs, 0 parity differences, and ~30 ms warm --cache runs.
  - title: One Tool, Multiple Functions
    details: Lint, format, and organize imports with a single unified CLI. Beats oxlint + oxfmt and Biome in combined lint + format workflows.
  - title: Highly Configurable
    details: Fine-grained control with 190+ rules across 15+ plugins covering TS/JS, STX, Markdown, CSS, JSON, YAML, Shell, and package manifests.
  - title: ESLint Compatible
    details: Supports ESLint-style disable comments, --fix-dry-run, --max-warnings, --rule overrides, and unused disable directive reporting for seamless migration.
  - title: TypeScript First
    details: Built with TypeScript for TypeScript, backed by a lexer-aware engine and native Zig worker pool for instant execution.
  - title: Smart Lexer-Safe Fixers
    details: Automatic code fixes run up to 5 passes without ever corrupting strings, template literals, comments, or regex patterns.
  - title: Rich Rule Set
    details: Comprehensive rules for error detection, code quality, style consistency, TypeScript, RegExp, STX templates, Shell, and Markdown linting.
  - title: Flexible Output & CI Ready
    details: Stylish, JSON, compact, SARIF, GitHub Actions, and summary reporters, plus --diff, -o/--output-file, --no-color, --staged, --changed, and --since.
  - title: Import Organization
    details: Automatically sort and organize imports, deduplicate entries, and separate type imports from value imports.
---

<script setup>
import {
  VPTeamMembers
} from 'vitepress/theme'
import { core } from './_data/team'
</script>

## Benchmarks at a Glance

Measured on an Apple M3 Pro (Bun 1.4.4, Node 26.13.1) against **oxlint 1.94.0**, **oxfmt 0.79.0**, **Biome 2.6.8**, **Prettier 3.10.2**, and **ESLint 10.15.0**. See the full [Benchmarks](/features/benchmarks) page for every table, methodology, and reproduction commands.

| Workload | Pickier | oxlint / oxfmt | Biome | ESLint / Prettier |
|----------|--------:|---------------:|------:|------------------:|
| Whole-project lint (322 TS files, CLI) | **48.7 ms** | 59.4 ms | 106 ms | 1.64 s (33.7x) |
| Large TS file format (1,279 lines, CLI) | **24.8 ms** | 79.7 ms (3.2x) | 153 ms (6.1x) | 289 ms (11.6x) |
| Large TS file format (in-memory API) | **462 µs** | 614 µs (1.3x) | 61.0 ms (stdin) | 19.8 ms (43x) |
| Large Markdown format (88 KB, in-memory) | **101 µs** | 1.58 ms (15.7x) | — | 79.0 ms (785x) |
| Combined lint + format (large file, CLI) | **63.8 ms** | 113 ms (1.8x) | 85.2 ms (1.3x) | 348 ms (5.5x) |
| Whole-repo Markdown (14,706 files, mdn/content) | **0.580 s** | 2.057 s (3.5x) | — | 79.7 s (137x) |

## Meet the Team

<VPTeamMembers :members="core" />
