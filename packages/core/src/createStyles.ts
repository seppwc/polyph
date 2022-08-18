import { debug, declarationCacheDynamic, properties } from './globals'
import type { Declaration, DynamicDeclaration } from './shared'
import { createClassName, declarationToStaticClassName } from './shared'
import { getStyldDynamic } from './utils'

let createStylesId = 0

type StylesObject<T extends string> = Record<T, Record<string, any>>

function declarationToDynamicClassName<P = Record<string, any>>(declaration: Declaration<(args: P) => string>, props: P): DynamicDeclaration {
  const decMap = declarationCacheDynamic.get(createStylesId)

  if (decMap === undefined)
    throw new Error('dynamicCacheMap accessed before createStyles Init')

  let dynamicDeclationObject = decMap.get(declaration.toString())

  if (!dynamicDeclationObject) {
    const [key, fn] = declaration

    const value = String(fn(props as any))

    dynamicDeclationObject = {
      id: undefined,
      props,
      key,
      value,
      className: createClassName(key, value, true),
      fn: fn as any,
    }

    decMap.set(declaration.toString(), dynamicDeclationObject)

    const dynamic = getStyldDynamic(properties.dynamicCount)

    const styleSheet = dynamic.sheet

    dynamicDeclationObject.id = styleSheet?.insertRule(`.${dynamicDeclationObject.className}{${key}:${value}}`, styleSheet.cssRules.length)
  }

  return dynamicDeclationObject
}

export function createStyles<StyleKeys extends string, Props extends Record<string, any>>(styles: StylesObject<StyleKeys>, defaultPropValues?: Props): Record<StyleKeys, string> & { update(p: Props): void } {
  declarationCacheDynamic.set(createStylesId, new Map())

  const dynamicStyles = new Set<DynamicDeclaration>()

  const classes: Record<StyleKeys, string> = {} as Record<StyleKeys, string>

  for (const [classNameKey, styleObject] of Object.entries(styles)) {
    classes[classNameKey as StyleKeys] = ''

    // eslint-disable-next-line prefer-const
    for (let [key, value] of Object.entries(styleObject as Record<string, any>)) {
      const prependString = classes[classNameKey as StyleKeys].length ? ' ' : ''
      if (typeof value === 'function') {
        properties.dynamicCount++
        const dynamicDeclaration = declarationToDynamicClassName([key, value], defaultPropValues)
        value = dynamicDeclaration.value
        dynamicStyles.add(dynamicDeclaration)

        classes[classNameKey as StyleKeys] = classes[classNameKey as StyleKeys].concat(prependString, dynamicDeclaration.className)
      }
      else {
        const className = declarationToStaticClassName([key, value as string])

        classes[classNameKey as StyleKeys] = classes[classNameKey as StyleKeys].concat(prependString, className)
      }
    }
  }

  createStylesId++

  return {
    ...classes,
    update(p: Props | ((p: Props) => Props)) {
      dynamicStyles.forEach((dec) => {
        updateDynamicDeclaration(dec, p)
      })
    },
  }
}

function isFunction(possibleFunc: unknown): possibleFunc is { (p: any): any } {
  return typeof possibleFunc === 'function'
}

function updateDynamicDeclaration<Props>(declaration: DynamicDeclaration, p: Props | ((p: Props) => Props)) {
  if (declaration.id === undefined)
    throw new Error(`no declaration id set ${JSON.stringify(declaration, null, 2)}`)

  const dynamic = getStyldDynamic()
  const styleSheet = dynamic.sheet
  const prev = declaration.value

  if (isFunction(p))
    p = p(declaration.props) as Props

  declaration.value = declaration.fn(p)
  declaration.props = p

  if (declaration.value !== prev) {
    styleSheet?.deleteRule(declaration.id)
    styleSheet?.insertRule(`.${declaration.className}{${declaration.key}:${declaration.value};}`, declaration.id)
    debug.isOn && console.log(`Dynamic Value Updated [${declaration.className}]:${JSON.stringify({ from: prev, to: declaration.value }, null, 4)}`)
  }
}

