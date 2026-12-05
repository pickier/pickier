import type { LintIssue, RuleContext, RuleModule } from '../../types'

const CODE_FILE_RE = /\.(?:ts|js|tsx|jsx|mts|mjs|cts|cjs|stx|vue|svelte)$/i

interface SecretPattern {
  name: string
  regex: RegExp
}

const SECRET_PATTERNS: SecretPattern[] = [
  { name: 'AWS Access Key ID', regex: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: 'GitHub Personal Access Token', regex: /\bghp_[A-Za-z0-9]{36}\b/g },
  { name: 'GitHub Fine-Grained Token', regex: /\bgithub_pat_[A-Za-z0-9_]{22,}\b/g },
  { name: 'Stripe Live Secret Key', regex: /\bsk_live_[A-Za-z0-9]{24,}\b/g },
  { name: 'Slack Token', regex: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/g },
  { name: 'Private Key Block', regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/g },
  { name: 'OpenAI Project Key', regex: /\bsk-proj-[A-Za-z0-9_-]{20,}\b/g },
]

// 1. security/no-hardcoded-secrets
export const noHardcodedSecretsRule: RuleModule = {
  meta: {
    docs: 'Detect accidentally committed hardcoded API keys, tokens, and private keys.',
    recommended: false,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    const issues: LintIssue[] = []
    const lines = content.split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      for (const { name, regex } of SECRET_PATTERNS) {
        regex.lastIndex = 0
        const m = regex.exec(line)
        if (m) {
          issues.push({
            filePath: context.filePath,
            line: i + 1,
            column: m.index + 1,
            ruleId: 'security/no-hardcoded-secrets',
            message: `Potential hardcoded ${name} detected`,
            severity: 'error',
            help: 'Move secrets into environment variables or a secret manager and rotate any exposed credentials.',
          })
        }
      }
    }

    return issues
  },
}

function stripCommentsAndStringsForCodeScan(line: string): string {
  // Replace string literals and comments with spaces while preserving column positions
  let out = ''
  let i = 0
  let inQuote: string | null = null
  while (i < line.length) {
    const ch = line[i]
    if (inQuote) {
      out += ' '
      if (ch === '\\' && i + 1 < line.length) {
        out += ' '
        i += 2
        continue
      }
      if (ch === inQuote)
        inQuote = null
      i++
      continue
    }
    if (ch === '\'' || ch === '"' || ch === '`') {
      inQuote = ch
      out += ' '
      i++
      continue
    }
    if (ch === '/' && line[i + 1] === '/') {
      out += ' '.repeat(line.length - i)
      break
    }
    if (ch === '/' && line[i + 1] === '*') {
      const end = line.indexOf('*/', i + 2)
      const stop = end === -1 ? line.length : end + 2
      out += ' '.repeat(stop - i)
      i = stop
      continue
    }
    out += ch
    i++
  }
  return out
}

// 2. security/no-inner-html
export const noInnerHtmlRule: RuleModule = {
  meta: {
    docs: 'Disallow unsafe `.innerHTML`, `.outerHTML`, and `insertAdjacentHTML()` DOM XSS sinks.',
    recommended: false,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    if (!CODE_FILE_RE.test(context.filePath))
      return []
    const issues: LintIssue[] = []
    const lines = content.split(/\r?\n/)
    const re = /\.(?:innerHTML|outerHTML)\s*(?:\+?=)|\.\s*insertAdjacentHTML\s*\(/g

    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim()
      if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*'))
        continue
      const code = stripCommentsAndStringsForCodeScan(lines[i])
      re.lastIndex = 0
      let m: RegExpExecArray | null
      while ((m = re.exec(code)) !== null) {
        issues.push({
          filePath: context.filePath,
          line: i + 1,
          column: m.index + 1,
          ruleId: 'security/no-inner-html',
          message: 'Avoid direct HTML injection via innerHTML/outerHTML/insertAdjacentHTML (XSS risk)',
          severity: 'warning',
          help: 'Prefer `.textContent`, DOM node APIs, or sanitize HTML explicitly before insertion.',
        })
      }
    }

    return issues
  },
}

// 3. security/no-document-write
export const noDocumentWriteRule: RuleModule = {
  meta: {
    docs: 'Disallow `document.write()` and `document.writeln()` calls.',
    recommended: false,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    if (!CODE_FILE_RE.test(context.filePath))
      return []
    const issues: LintIssue[] = []
    const lines = content.split(/\r?\n/)
    const re = /\bdocument\s*\.\s*write(?:ln)?\s*\(/g

    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim()
      if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*'))
        continue
      const code = stripCommentsAndStringsForCodeScan(lines[i])
      re.lastIndex = 0
      let m: RegExpExecArray | null
      while ((m = re.exec(code)) !== null) {
        issues.push({
          filePath: context.filePath,
          line: i + 1,
          column: m.index + 1,
          ruleId: 'security/no-document-write',
          message: 'Avoid `document.write()` / `document.writeln()` (XSS and parser-blocking risk)',
          severity: 'warning',
          help: 'Use standard DOM manipulation or template rendering instead of `document.write()`.',
        })
      }
    }

    return issues
  },
}

// 4. security/no-implied-eval
export const noImpliedEvalRule: RuleModule = {
  meta: {
    docs: 'Disallow implied eval via `setTimeout("...")`, `setInterval("...")`, or `new Function(...)`.',
    recommended: false,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    if (!CODE_FILE_RE.test(context.filePath))
      return []
    const issues: LintIssue[] = []
    const lines = content.split(/\r?\n/)
    const timerStringRe = /\b(?:setTimeout|setInterval|execScript)\s*\(\s*['"`]/g
    const newFunctionRe = /\bnew\s+Function\s*\(/g

    for (let i = 0; i < lines.length; i++) {
      const rawLine = lines[i]
      const trimmed = rawLine.trim()
      if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*'))
        continue
      // Strip trailing line comment only so string arguments to setTimeout remain visible
      const commentIdx = rawLine.indexOf('//')
      const lineToCheck = commentIdx !== -1 && !/['"`].*\/\//.test(rawLine.slice(0, commentIdx))
        ? rawLine.slice(0, commentIdx)
        : rawLine

      timerStringRe.lastIndex = 0
      let m: RegExpExecArray | null
      while ((m = timerStringRe.exec(lineToCheck)) !== null) {
        issues.push({
          filePath: context.filePath,
          line: i + 1,
          column: m.index + 1,
          ruleId: 'security/no-implied-eval',
          message: 'Implied eval: pass a function callback instead of a string to setTimeout/setInterval',
          severity: 'error',
          help: 'Replace the string argument with an arrow function `() => { ... }`.',
        })
      }

      const codeOnly = stripCommentsAndStringsForCodeScan(rawLine)
      newFunctionRe.lastIndex = 0
      while ((m = newFunctionRe.exec(codeOnly)) !== null) {
        issues.push({
          filePath: context.filePath,
          line: i + 1,
          column: m.index + 1,
          ruleId: 'security/no-implied-eval',
          message: 'Avoid `new Function(...)` dynamic code execution',
          severity: 'error',
          help: 'Refactor to avoid dynamically compiling strings into executable functions.',
        })
      }
    }

    return issues
  },
}
