# Benchmarks

How Pickier compares with **oxlint**, **oxfmt**, **Biome**, **Prettier**, and **ESLint**. All benchmark suites live in [`benchmarks/`](https://github.com/pickier/pickier/tree/main/benchmarks) and use [mitata](https://github.com/evanwashere/mitata) for in-process and CLI timings, plus [hyperfine](https://github.com/sharkdp/hyperfine) for whole-repository corpus runs.

## Highlights

| Benchmark | Pickier | Next Fastest | Speedup vs Next | vs ESLint / Prettier |
|-----------|--------:|-------------:|----------------:|---------------------:|
| Whole-project lint (322 TS files, CLI) | **48.7 ms** | 59.4 ms (oxlint) | **1.2x faster** | **33.7x faster** than ESLint (1.64 s) |
| Large TS file lint (1,279 lines, CLI) | **46.2 ms** | 69.1 ms (oxlint) | **1.5x faster** | **8.2x faster** than ESLint (380 ms) |
| Large TS file format (1,279 lines, CLI) | **24.8 ms** | 79.7 ms (oxfmt) | **3.2x faster** | **11.6x faster** than Prettier (289 ms) |
| Large TS file format (in-memory API) | **462 µs** | 614 µs (oxfmt) | **1.3x faster** | **42.9x faster** than Prettier (19.8 ms) |
| Large Markdown format (88 KB, in-memory) | **101 µs** | 1.58 ms (oxfmt) | **15.7x faster** | **785x faster** than Prettier (79.0 ms) |
| Combined lint + format (large file, CLI) | **63.8 ms** | 85.2 ms (Biome) | **1.3x faster** | **5.5x faster** than ESLint + Prettier (348 ms) |
| Whole-repo Markdown (14,706 files, mdn/content) | **0.580 s** | 2.057 s (oxfmt) | **3.5x faster** | **137x faster** than Prettier (79.7 s) |
| Incremental `--cache` (322 TS files, warm) | **~30–38 ms** | — | Stat fast-path | Avoids re-reading unchanged files |

## Test Environment

- **CPU**: Apple M3 Pro (11 cores, ~3.4–3.6 GHz)
- **Runtime**: Bun 1.4.4 (`arm64-darwin`), Node 26.13.1 (for ESLint, oxlint, and the oxfmt/Prettier launchers)
- **Tools**: Pickier (npm build + native Zig engine with 56 rule IDs), oxlint 1.94.0, oxfmt 0.79.0, Biome 2.6.8, Prettier 3.10.2, ESLint 10.15.0 with typescript-eslint 8.73.0

## What Is Being Compared

oxfmt, Prettier, and Biome parse each file into an AST and reprint it. Pickier's formatter is line-based: for code, it handles whitespace, indentation, quotes, spacing, semicolons, and import organization. For Markdown, it handles trailing whitespace, blank lines, and the final newline, while leaving fenced code blocks and hard line breaks verbatim. Read the formatting numbers as "time to get a formatted project", not as a parser-for-parser race.

Each linter runs its own default rule set. ESLint uses its recommended rules plus typescript-eslint's, since it will not run without a config. Pickier's CLI lints TS/JS files with its native Zig engine across every CPU core, verified to have **0 parity differences** against its TypeScript rules across all 635 repository and benchmark files.

Formatters run in check mode so nothing is written. Every suite verifies that each tool actually ran and covered all target files before timing begins.

## Linting: Pickier vs oxlint vs Biome vs ESLint

From `bench:lint`. One CLI invocation per fixture, followed by all three fixtures in sequence, and a whole-project run over `packages/pickier/src` (322 TypeScript files) in a single invocation.

| Workload | Pickier (API) | Pickier (CLI) | oxlint | Biome | ESLint |
|----------|--------------:|--------------:|-------:|------:|-------:|
| Small (52 lines) | **244 µs** | **36.2 ms** | 71.6 ms (2.0x) | 97.0 ms (2.7x) | 323 ms (8.9x) |
| Medium (419 lines) | **2.20 ms** | **34.5 ms** | 65.4 ms (1.9x) | 64.1 ms (1.9x) | 382 ms (11.1x) |
| Large (1,279 lines) | **5.77 ms** | **46.2 ms** | 69.1 ms (1.5x) | 107 ms (2.3x) | 380 ms (8.2x) |
| All three fixtures (sequential) | **10.2 ms** | **110 ms** | 183 ms (1.7x) | 207 ms (1.9x) | 955 ms (8.7x) |
| Whole project (322 files, 1 run) | — | **48.7 ms** | 59.4 ms (1.2x) | 106 ms (2.2x) | 1.64 s (33.7x) |

## Native Zig Engine vs TypeScript Engine

Pickier automatically routes TS/JS linting through its compiled Zig engine (`56` native rule IDs, all built-in checks + default and commonly enabled plugin rules), falling back seamlessly to TypeScript for custom plugins or non-code files (`.stx`, `.md`, `.css`, `.json`, `.yaml`, `.sh`).

Timed via `packages/zig/scripts/parity.ts` across all **635** repository + benchmark fixture files:

| Rule Suite (635 files) | Native Zig | TypeScript | Speedup | Parity Differences |
|------------------------|-----------:|-----------:|--------:|-------------------:|
| All default rules (18 rules) | **25 ms** | 782 ms | **31.3x faster** | **0** |
| `ts/no-empty-interface` | **10 ms** | 92 ms | **9.2x faster** | **0** |
| `eslint/no-new-wrappers` | **11 ms** | 130 ms | **11.8x faster** | **0** |
| `eslint/no-with` | **10 ms** | 128 ms | **12.8x faster** | **0** |
| `eslint/no-eval` | **9 ms** | 82 ms | **9.1x faster** | **0** |
| `general/no-irregular-whitespace` | **10 ms** | 87 ms | **8.7x faster** | **0** |

### Incremental Cache (`--cache`)

With `--cache`, Pickier records file `(mtimeMs, size)` alongside content hashes so unchanged files skip both disk reads and re-linting, while still falling back to content hashes on fresh CI checkouts:

| Run (`packages/pickier/src`, 322 files) | Time | Notes |
|-----------------------------------------|-----:|-------|
| Uncached (native Zig) | 48.7 ms | Full lint across all 322 files |
| Cold `--cache` | 76.5 ms | Full lint + initial hash & cache write |
| Warm `--cache` (avg of 5 runs) | **37.7 ms** (~30 ms steady-state) | Stat-based fast-path skips reading unchanged files |

## TypeScript Formatting: In Memory

From `bench:format-comparison`. Pickier, oxfmt, and Prettier run in-process through their JS APIs; Biome has no JS formatting API and is piped through stdin.

| File | Pickier | oxfmt | Prettier | Biome (stdin) |
|------|--------:|------:|---------:|--------------:|
| Small (52 lines, 1.1 KB) | **18.4 µs** | 55.5 µs (3.0x) | 968 µs (52.6x) | 55.0 ms |
| Medium (419 lines, 10.3 KB) | **173 µs** | 248 µs (1.4x) | 7.23 ms (41.8x) | 59.3 ms |
| Large (1,279 lines, 31.3 KB) | **462 µs** | 614 µs (1.3x) | 19.8 ms (42.9x) | 61.0 ms |
| Large x 20 (throughput) | **8.53 ms** | 11.3 ms (1.3x) | 323 ms (37.9x) | 1.11 s |

## TypeScript Formatting: CLI

Every tool spawns a process and reads the file from disk in check mode with no config file in the working directory.

| File | Pickier | oxfmt | Biome | Prettier |
|------|--------:|------:|------:|---------:|
| Small (52 lines) | **24.4 ms** | 56.6 ms (2.3x) | 61.8 ms (2.5x) | 108 ms (4.4x) |
| Medium (419 lines) | **33.6 ms** | 55.8 ms (1.7x) | 70.6 ms (2.1x) | 135 ms (4.0x) |
| Large (1,279 lines) | **24.8 ms** | 79.7 ms (3.2x) | 153 ms (6.1x) | 289 ms (11.6x) |
| All three, sequentially | **82.2 ms** | 179 ms (2.2x) | 232 ms (2.8x) | 382 ms (4.7x) |

## Markdown Formatting: In Memory

From `bench:markdown`. Each tool formats the same Markdown string through its JS API: Pickier `formatCode()`, oxfmt `format()`, Prettier `format({ parser: 'markdown' })`.

| File | Pickier | oxfmt | Prettier |
|------|--------:|------:|---------:|
| Small (88 lines, 2.3 KB) | **3.71 µs** | 49.0 µs (13.2x) | 805 µs (217x) |
| Medium (451 lines, 14.9 KB) | **19.3 µs** | 101 µs (5.2x) | 6.47 ms (335x) |
| Large (1,755 lines, 88.0 KB) | **101 µs** | 1.58 ms (15.7x) | 79.0 ms (785x) |
| All three x 10 (throughput) | **1.25 ms** | 17.7 ms (14.2x) | 870 ms (696x) |

## Markdown: mdn/content Whole Repository

The whole of `mdn/content` (pinned at `5fd3b03e9ad1`): **14,706** `.md` files (**57.9 MB**), `--check` over `files/**/*.md` from the repository root, timed with hyperfine (1 warmup, 10 runs; 3 for Prettier). Both Pickier and oxfmt use all 11 cores unless limited (`PICKIER_WORKERS=0` vs `--threads=1`).

| Tool | Mean ± σ | Min … Max | vs Pickier |
|------|---------:|----------:|-----------:|
| **Pickier** | **0.580 s ± 0.010 s** | 0.566 … 0.598 s | 1.0x |
| Pickier (1 thread) | 0.820 s ± 0.021 s | 0.802 … 0.867 s | 1.4x slower |
| oxfmt | 2.057 s ± 0.041 s | 2.008 … 2.114 s | 3.5x slower |
| oxfmt (`--threads=1`) | 5.460 s ± 0.052 s | 5.395 … 5.543 s | 9.4x slower |
| Prettier | 79.699 s ± 1.300 s | 78.766 … 81.184 s | 137x slower |

## Combined: Lint + Format Workflow

From `bench:combined`. Lint and format-check each fixture. Pickier and Biome run as a single tool; oxlint + oxfmt and ESLint + Prettier pair two tools.

| File | Pickier (API) | Pickier (CLI) | Biome | oxlint + oxfmt | ESLint + Prettier |
|------|--------------:|--------------:|------:|---------------:|------------------:|
| Small (52 lines) | **230 µs** | **52.1 ms** | 58.0 ms (1.1x) | 103 ms (2.0x) | 259 ms (5.0x) |
| Medium (419 lines) | **1.74 ms** | **64.3 ms** | 70.3 ms (1.1x) | 106 ms (1.6x) | 319 ms (5.0x) |
| Large (1,279 lines) | **6.15 ms** | **63.8 ms** | 85.2 ms (1.3x) | 113 ms (1.8x) | 348 ms (5.5x) |
| All three (batch) | **14.7 ms** | **459 ms** | 751 ms (1.6x) | 1.12 s (2.4x) | 2.66 s (5.8x) |

## Running Benchmarks

```bash
bun run --cwd packages/pickier build   # the CLI benchmarks spawn the npm build
cd benchmarks
bun install

bun run bench:lint                # Linting: Pickier vs oxlint vs Biome vs ESLint
bun run bench:format-comparison   # TypeScript formatting: in-memory and CLI
bun run bench:markdown            # Markdown formatting: in-memory API
bun run bench:combined            # Combined lint + format workflows
bun run bench:markdown-corpus     # Whole-repo Markdown (clones mdn/content, ~200 MB)
```

ESLint, oxlint, and the oxfmt/Prettier launchers require Node on `PATH`. See [`benchmarks/README.md`](https://github.com/pickier/pickier/blob/main/benchmarks/README.md) for every suite and option.
