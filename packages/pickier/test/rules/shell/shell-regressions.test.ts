import { describe, expect, it } from 'bun:test'
import { defaultConfig } from '../../../src/config'
import { heredocDelimiter } from '../../../src/rules/shell/_shared'
import { commandSubstitutionRule } from '../../../src/rules/shell/command-substitution'
import { functionStyleRule } from '../../../src/rules/shell/function-style'
import { keywordSpacingRule } from '../../../src/rules/shell/keyword-spacing'
import { noLsParsingRule } from '../../../src/rules/shell/no-ls-parsing'
import { noTrailingSemicolonsRule } from '../../../src/rules/shell/no-trailing-semicolons'
import { noUselessCatRule } from '../../../src/rules/shell/no-useless-cat'
import { operatorSpacingRule } from '../../../src/rules/shell/operator-spacing'
import { preferDoubleBracketsRule } from '../../../src/rules/shell/prefer-double-brackets'

const ctx = { filePath: 'script.sh', config: defaultConfig }

describe('shell plugin & rule regressions', () => {
  it('recognizes backslash-escaped and hyphenated heredoc delimiters', () => {
    expect(heredocDelimiter('cat <<\\EOF')).toBe('EOF')
    expect(heredocDelimiter('cat <<END-OF-FILE')).toBe('END-OF-FILE')
    expect(heredocDelimiter('cat <<-\'END-OF-FILE\'')).toBe('END-OF-FILE')
  })

  it('operator-spacing does not corrupt regex classes, array subscripts, or POSIX classes', () => {
    const src = 'grep [a-z] file\nunset arr[0]\nif [[ "$x" =~ [[:digit:]] ]]; then echo ok; fi\n'
    expect(operatorSpacingRule.check(src, ctx)).toEqual([])
    expect(operatorSpacingRule.fix!(src, ctx)).toBe(src)
  })

  it('no-trailing-semicolons preserves find \\; and case fallthrough ;&', () => {
    const src = 'find . -exec rm {} \\;\ncase "$x" in\n  a) echo 1 ;&\n  b) echo 2 ;;\nesac\n'
    expect(noTrailingSemicolonsRule.check(src, ctx)).toEqual([])
    expect(noTrailingSemicolonsRule.fix!(src, ctx)).toBe(src)
  })

  it('prefer-double-brackets skips comments, heredocs, and -a/-o tests', () => {
    const src = '#!/bin/bash\n# [ "$a" = "$b" ]\nif [ "$a" -a "$b" ]; then echo ok; fi\n'
    expect(preferDoubleBracketsRule.fix!(src, ctx)).toBe(src)
  })

  it('function-style preserves Allman braces and skips heredocs', () => {
    const allman = 'function foo\n{\n  echo hi\n}\n'
    expect(functionStyleRule.fix!(allman, ctx)).toBe('foo()\n{\n  echo hi\n}\n')
    const heredoc = 'cat <<EOF\nfunction bar {\nEOF\n'
    expect(functionStyleRule.fix!(heredoc, ctx)).toBe(heredoc)
  })

  it('command-substitution tracks double quotes and preserves non-special backslashes', () => {
    expect(commandSubstitutionRule.fix!('echo "it\'s `date`"\n', ctx)).toBe('echo "it\'s $(date)"\n')
    expect(commandSubstitutionRule.fix!('x=`printf "\\n"`\n', ctx)).toBe('x=$(printf "\\n")\n')
  })

  it('keyword-spacing ignores snake_case vars ending in _done/_do and ls/cat ignore ||', () => {
    expect(keywordSpacingRule.check('is_done=1\nfoo_do=2\n', ctx)).toEqual([])
    expect(noLsParsingRule.check('ls /dir || true\n', ctx)).toEqual([])
    expect(noUselessCatRule.check('cat f || exit 1\n', ctx)).toEqual([])
  })
})
