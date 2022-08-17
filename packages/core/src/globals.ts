import type { DynamicDeclaration } from './shared'

export const debug = {
  isOn: false,
  counter: 0,

}

export const properties = {
  prefix: 's',
  theme: undefined,
  dynamicCount: 0,
  addReferenceClass: false,
}

export const declarationCacheStatic = new Map<string, string>()

export const declarationCacheDynamic = new Map<number, Map<string, DynamicDeclaration>>()

export function setup(options = { debug: false, classPrefix: 's', theme: undefined, addReferenceClass: false }) {
  options = { ...properties, ...options }

  if (options.debug)
    debug.isOn = options.debug

  if (options.classPrefix)
    properties.prefix = options.classPrefix

  if (options.theme)
    properties.theme = options.theme
}
