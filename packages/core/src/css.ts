import { createCSSDeclarationsFromString, createStaticClassNamesFromDeclaration } from './shared'
import { stripNewLine } from './utils'

function bindTemplateStringsWithVars(str: TemplateStringsArray, vars: any[]): string {
  return str.reduce((acc, chunk, index) => {
    let value = ''

    if (index in vars)
      value = String(vars[index]).trim()

    return acc.concat(stripNewLine(chunk), stripNewLine(value))
  }, '')
}

export function css(strings: TemplateStringsArray, ...vars: any[]): string {
  const cssString = bindTemplateStringsWithVars(strings, vars)

  const declarations = createCSSDeclarationsFromString(cssString)

  const classNames = createStaticClassNamesFromDeclaration(declarations)

  return classNames
}
