import { debug, declarationCacheStatic, properties } from './globals'
import { getStyldCache, hash32, kebabize } from './utils'

export type Declaration<T = string> = T extends (args: any) => string ? [string, (p: Parameters<T>) => string] : [string, string]

export interface DynamicDeclaration {
  id: number | undefined
  props: Record<string, any>
  key: string
  value: string
  className: string
  fn: (props: Record<string, any>) => string
}

export function createCSSDeclarationsFromString(str: string): Array<Declaration> {
  return str.split(';').map(e => e.trim()).map((e) => {
    const [key, val] = e.split(':')
    return [key?.trim(), val?.trim()]
  }).filter(e => e[0] !== '') as Array<[string, string]>
}

export function declarationToStaticClassName(declaration: Declaration) {
  let className = declarationCacheStatic.get(declaration.toString())

  if (!className) {
    const [key, value] = declaration

    declarationCacheStatic.set(declaration.toString(), className = createClassName(key, value, false))

    const cache = getStyldCache()

    const styleSheet = cache.sheet

    styleSheet?.insertRule(`.${className}{${kebabize(key)}:${value}}`)
  }

  return className
}

export function createStaticClassNamesFromDeclaration(declarations: Array<Declaration>) {
  return declarations.reduce((acc, cur) => acc.concat(declarationToStaticClassName(cur), ' '), '').trim()
}

export function createClassName(key: string, value: string, dynamic = false): string {
  debug.isOn && debug.counter++

  if (debug)
    return `${properties.prefix}-${dynamic ? `${key}-dynamic-${properties.dynamicCount}` : `${key}-${hash32(value)}-${debug.counter}`}`

  return `${properties.prefix}-${dynamic ? `dynamic-${properties.dynamicCount}` : hash32(`${key}:${value}`)}`
}
