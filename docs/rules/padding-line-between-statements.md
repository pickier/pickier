# style/padding-line-between-statements

Enforce logical blank lines around multi-line control-flow blocks, early-exit guard clauses, and multi-line route declarations. Works as both a lint rule (`--fix`) and a code formatter pass (`formatCode` / `--mode format`).

## What It Enforces

- A blank line after early-exit guards (`if (!user)\n  return ...`) before continuing with main logic
- A blank line before multi-line control-flow or declaration blocks (`if`, `for`, `while`, `switch`, `try`, `do`, `function`, `class`, multi-line `route.*`)
- A blank line after closed multi-line blocks before subsequent statements
- Preserves `if`/`else if`/`else`, `try`/`catch`/`finally`, `do`/`while`, leading attached comments, consecutive single-line route registrations, object/array literals, and multi-line template literals
- Keeps an early-exit guard attached to the variable declaration directly above it when the guard checks that variable (`const user = ...\nif (!user)\n  return ...`)

## Configuration

```ts
// config/code-style.ts or pickier.config.ts
export default {
  pluginRules: {
    'style/padding-line-between-statements': 'warn',

    // Or customize individual behaviors:
    // 'style/padding-line-between-statements': ['warn', {
    //   blankLineBeforeBlock: true,
    //   blankLineAfterBlock: true,
    //   blankLineAfterGuard: true,
    //   blankLineBeforeReturn: false,
    //   keepGuardWithDeclaration: true,
    //   blankLineBetweenRouteBlocks: true,
    // }],
  },
}
```
