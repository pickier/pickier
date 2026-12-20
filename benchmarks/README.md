# Pickier Benchmarks

Performance benchmarks comparing Pickier against other tools. All benchmarks use [mitata](https://github.com/evanwashere/mitata) and run on Bun.

## Results

Measured on an Apple M3 Pro (11 cores) with Bun 1.4.4 and Node 26.13.1. Tool versions: oxfmt 0.79.0, oxlint 1.94.0, Prettier 3.10.2, Biome 2.6.8, and ESLint 10.15.0 with typescript-eslint 8.73.0. The mitata suites report means; the `mdn/content` corpus run reports hyperfine's mean ± σ.

The tools do not do identical work, so read the numbers with that in mind:

- **Formatting:** oxfmt, Prettier and Biome parse each file to an AST and reprint it. Pickier's formatter is line-based (whitespace, indentation, quotes, spacing, semicolons, imports). For Markdown it normalizes whitespace and leaves code blocks verbatim.
- **Linting:** each linter runs its own default rule set, which differs from tool to tool. ESLint uses `eslint.config.js` here, its recommended rules plus typescript-eslint's, because without a config it exits before linting.

Every formatter runs in check mode. Before anything is timed, each suite confirms that every tool actually ran and produced output, so a tool that exits early is never timed. The whole-project row also confirms each linter covered all 322 files.

### Markdown — mdn/content (CLI, whole repository)

From `bench:markdown-corpus`. mdn/content pinned at `5fd3b03e9ad1`: 14,706 `.md` files (57.9 MB), `--check` over `files/**/*.md`, timed with hyperfine (1 warmup, 10 runs; 3 for Prettier). Pickier is the npm build and, like oxfmt, uses every core unless told otherwise. The single-thread rows pair `PICKIER_WORKERS=0` with oxfmt's `--threads=1`.

| Tool | Mean ± σ | Min … Max | vs Pickier |
|------|---------:|----------:|-----------:|
| **Pickier** | **0.580 s ± 0.010 s** | 0.566 … 0.598 s | 1.0x |
| Pickier (1 thread) | 0.820 s ± 0.021 s | 0.802 … 0.867 s | 1.4x slower |
| oxfmt | 2.057 s ± 0.041 s | 2.008 … 2.114 s | 3.5x slower |
| oxfmt (`--threads=1`) | 5.460 s ± 0.052 s | 5.395 … 5.543 s | 9.4x slower |
| Prettier | 79.699 s ± 1.300 s | 78.766 … 81.184 s | 137x slower |

On one thread each, Pickier is 6.7x faster than oxfmt.

### Markdown — in-memory API

From `bench:markdown`: each tool formats the same string through its JS API: Pickier `formatCode()`, oxfmt `format()`, Prettier `format({ parser: 'markdown' })`. The fixtures are copies of this repo's docs.

| File | Pickier | oxfmt | Prettier |
|------|--------:|------:|---------:|
| Small (88 lines, 2.3 KB) | **3.71 µs** | 49.0 µs (13.2x) | 805 µs (217x) |
| Medium (451 lines, 14.9 KB) | **19.3 µs** | 101 µs (5.2x) | 6.47 ms (335x) |
| Large (1,755 lines, 88.0 KB) | **101 µs** | 1.58 ms (15.7x) | 79.0 ms (785x) |
| All three x 10 (throughput) | **1.25 ms** | 17.7 ms (14.2x) | 870 ms (696x) |

### TypeScript formatting — in-memory API

From `bench:format-comparison`. Pickier, oxfmt and Prettier run in-process through their JS APIs; Biome has no JS formatting API, so it is piped through stdin.

| File | Pickier | oxfmt | Prettier | Biome (stdin) |
|------|--------:|------:|---------:|--------------:|
| Small (52 lines, 1.1 KB) | **18.4 µs** | 55.5 µs (3.0x) | 968 µs (52.6x) | 55.0 ms |
| Medium (419 lines, 10.3 KB) | **173 µs** | 248 µs (1.4x) | 7.23 ms (41.8x) | 59.3 ms |
| Large (1,279 lines, 31.3 KB) | **462 µs** | 614 µs (1.3x) | 19.8 ms (42.9x) | 61.0 ms |
| Large x 20 (throughput) | **8.53 ms** | 11.3 ms (1.3x) | 323 ms (37.9x) | 1.11 s |

### TypeScript formatting — CLI

Every tool spawns a process and reads the file from disk, in check mode, with no config file in the working directory. Pickier is the npm build (`dist/bin/cli.js`).

| File | Pickier | oxfmt | Biome | Prettier |
|------|--------:|------:|------:|---------:|
| Small (52 lines) | **24.4 ms** | 56.6 ms (2.3x) | 61.8 ms (2.5x) | 108 ms (4.4x) |
| Medium (419 lines) | **33.6 ms** | 55.8 ms (1.7x) | 70.6 ms (2.1x) | 135 ms (4.0x) |
| Large (1,279 lines) | **24.8 ms** | 79.7 ms (3.2x) | 153 ms (6.1x) | 289 ms (11.6x) |
| All three, sequentially | **82.2 ms** | 179 ms (2.2x) | 232 ms (2.8x) | 382 ms (4.7x) |

### Linting — Pickier vs ESLint vs oxlint vs Biome

From `bench:lint`, with each linter on its default rules (see above):

- **`pickier (api)`:** `runLintProgrammatic()` in-process, with no process start.
- **CLIs:** every other column spawns the tool's CLI. Pickier's is the npm build, which lints TS/JS files with its native Zig engine (`dist/native`, 56 native rule IDs, 0 parity differences) on every core, and reports exactly what its TypeScript rules report.

| File | Pickier (api) | Pickier (cli) | oxlint | Biome | ESLint |
|------|-------------:|--------------:|-------:|------:|-------:|
| Small (52 lines) | **244 µs** | **36.2 ms** | 71.6 ms (2.0x) | 97.0 ms (2.7x) | 323 ms (8.9x) |
| Medium (419 lines) | **2.20 ms** | **34.5 ms** | 65.4 ms (1.9x) | 64.1 ms (1.9x) | 382 ms (11.1x) |
| Large (1,279 lines) | **5.77 ms** | **46.2 ms** | 69.1 ms (1.5x) | 107 ms (2.3x) | 380 ms (8.2x) |
| All three, one process each | **10.2 ms** | **110 ms** | 183 ms (1.7x) | 207 ms (1.9x) | 955 ms (8.7x) |
| Whole project (`packages/pickier/src`, 322 files, one invocation) | — | **48.7 ms** | 59.4 ms (1.2x) | 106 ms (2.2x) | 1.64 s (33.7x) |
| Warm `--cache` (`packages/pickier/src`, 322 files, stat fast-path) | — | **~30–38 ms** | — | — | — |

### Combined — Lint + Format Workflow

From `bench:combined`: lint and format-check each fixture. Pickier does both in one tool; the others take two tools, except Biome, which does both in one `biome check`.

| File | Pickier (api) | Pickier (cli) | Biome | oxlint + oxfmt | ESLint + Prettier |
|------|-------------:|--------------:|------:|---------------:|------------------:|
| Small (52 lines) | **230 µs** | **52.1 ms** | 58.0 ms (1.1x) | 103 ms (2.0x) | 259 ms (5.0x) |
| Medium (419 lines) | **1.74 ms** | **64.3 ms** | 70.3 ms (1.1x) | 106 ms (1.6x) | 319 ms (5.0x) |
| Large (1,279 lines) | **6.15 ms** | **63.8 ms** | 85.2 ms (1.3x) | 113 ms (1.8x) | 348 ms (5.5x) |
| All three, one process each | **14.7 ms** | **459 ms** | 751 ms (1.6x) | 1.12 s (2.4x) | 2.66 s (5.8x) |

## Running

```bash
bun install
bun run --cwd ../packages/pickier build   # CLI benchmarks spawn the npm build

# All benchmarks
bun run bench

# Individual suites
bun run bench:lint        # Linting: Pickier vs ESLint vs oxlint vs Biome
bun run bench:format      # Formatting: Pickier vs Prettier vs Biome
bun run bench:combined    # Combined lint + format workflows
bun run bench:format-comparison  # Pickier vs oxfmt vs Biome vs Prettier
bun run bench:markdown    # Markdown in memory: Pickier vs oxfmt vs Prettier
bun run bench:markdown-corpus  # Markdown on mdn/content: CLI vs CLI (clones ~200 MB)
bun run bench:memory      # Memory usage under repeated operations
bun run bench:parsing     # AST parsing: TypeScript vs Babel
bun run bench:rules       # Individual rule execution overhead
bun run bench:comparison  # Comparison tables with detailed output
bun run bench:breakdown   # Per-file-size analysis with code metrics
bun run bench:all         # lint + format + combined sequentially
```

## Benchmark Suites

### Linting (`bench:lint`)

Pickier (in-process API and CLI), ESLint, oxlint and Biome on the small, medium and large fixtures, one file per invocation, then on a whole project in one invocation: a fresh copy of `packages/pickier/src` (299 files). Each CLI is run once before timing to confirm it works, and the project run checks that every tool linted every file.

### Formatting (`bench:format`)

Compares Pickier's formatting against Prettier and Biome. Covers single-file formatting, multi-file batches, in-memory string formatting, and parallel processing.

### Combined (`bench:combined`)

Tests real-world lint + format workflows. Compares Pickier's integrated approach against running ESLint + Prettier as separate tools, both sequential and parallel.

### Format Comparison (`bench:format-comparison`)

Head-to-head formatting comparison of Pickier, oxfmt, Biome, and Prettier. Includes in-memory API, CLI single-file, CLI batch, and throughput benchmarks. Pickier, oxfmt and Prettier use their JS APIs in memory; Biome has no JS formatting API, so it is called via stdin.

### Markdown (`bench:markdown`)

Pickier, oxfmt and Prettier formatting the Markdown fixtures in memory through their JS APIs, per file and as a throughput loop. Each tool formats every fixture once before timing so a failing tool cannot be timed.

### Markdown Corpus (`bench:markdown-corpus`)

CLI-vs-CLI on a real repository: mdn/content, pinned to one commit and shallow-cloned into `.cache/mdn-content` on first run. Pickier, oxfmt (all cores and `--threads=1`) and Prettier each run `--check` over `files/**/*.md` from the corpus root. A sanity pass aborts if any tool exits with anything but 0 or 1, and the run refuses to start if the corpus has local changes. Timing uses hyperfine when installed and a built-in loop otherwise; results go to `results/`.

| Variable | Default | |
|----------|--------:|-|
| `MD_BENCH_RUNS` | 10 | runs per tool |
| `MD_BENCH_PRETTIER_RUNS` | 3 | Prettier takes over a minute per run |
| `MD_BENCH_SKIP_PRETTIER` | unset | `1` leaves Prettier out |

### Memory (`bench:memory`)

Measures memory consumption under load: repeated operations (100x, 1000x), stability/leak detection, large batch processing, and concurrent processing.

### Parsing (`bench:parsing`)

Compares TypeScript's built-in parser against Babel for AST generation speed, traversal, repeated parsing, and error recovery.

### Rules (`bench:rules`)

Measures individual rule execution times, multi-rule overhead, scaling by file size, and plugin coordination costs.

### Comparison Report (`bench:comparison`)

Generates formatted comparison tables covering linting, formatting, combined workflows, throughput, and batch processing.

### Breakdown (`bench:breakdown`)

Per-file-size analysis with detailed code metrics (lines, code density, imports/exports, functions, classes, interfaces) and scaling characteristics.

## Fixtures

Three TypeScript files in `fixtures/` designed to cover different scales:

| Fixture | Lines | Size | Description |
|---------|------:|-----:|-------------|
| `small.ts` | 52 | 1 KB | Simple class with basic TypeScript patterns |
| `medium.ts` | 419 | 10 KB | Multiple classes, async/await, Express patterns |
| `large.ts` | 1,279 | 31 KB | Full application with services, repositories, and complex types |

And three Markdown files in `fixtures/markdown/`, copied from this repository's docs:

| Fixture | Lines | Size | Source |
|---------|------:|-----:|--------|
| `small.md` | 88 | 2.3 KB | `docs/usage.md` |
| `medium.md` | 451 | 14.9 KB | `docs/rules/markdown.md` |
| `large.md` | 1,755 | 88.0 KB | `CHANGELOG.md` |

## Environment Variables

```bash
PICKIER_CONCURRENCY=16       # Parallel file processing workers (default: 8)
PICKIER_NO_AUTO_CONFIG=1     # Skip config file loading
PICKIER_TIMEOUT_MS=8000      # Glob timeout in ms
PICKIER_RULE_TIMEOUT_MS=5000 # Per-rule timeout in ms
PICKIER_BENCH_ZIG=1          # CLI benchmarks spawn packages/zig's build instead of the npm CLI
PICKIER_WORKERS=4            # Worker threads for a run over many files (default: one per core; 0 = main thread only)
PICKIER_NATIVE=0             # Lint on the TypeScript path only, without the native engine
```

## Tips for Accurate Results

- Close other applications to reduce CPU noise
- Put the Bun you mean to measure first on `PATH`: the CLI benchmarks spawn `bun`, and an older Bun found first changes Pickier's numbers
- ESLint, oxlint and the oxfmt and Prettier launchers need Node on `PATH`; without it they fail, and the sanity checks stop the run
- Run multiple times for statistical significance
- First runs are often slower due to JIT warmup
