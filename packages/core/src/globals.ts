import type { DynamicDeclaration } from './shared'

export const debug = {
  isOn: false,
  counter: 0,

}

export const properties = {
  prefix: 'p',
  theme: undefined,
  dynamicCount: 0,
  addReferenceClass: false,
}

export const declarationCacheStatic = new Map<string, string>()

export const declarationCacheDynamic = new Map<number, Map<string, DynamicDeclaration>>()

const defaults = { debug: false, classPrefix: 's', theme: undefined, addReferenceClass: false }
interface SetupOptions {
  debug: boolean
  prefix: string
  theme: any
  addReferenceClass: boolean
}
export function setup(options?: Partial<SetupOptions>) {
  options = { ...properties, ...defaults, ...options }

  const { debug: isDebugOn } = options

  if (isDebugOn)
    debug.isOn = isDebugOn

  Object.assign(properties, options)
}
