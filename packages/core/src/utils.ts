type StyleSheetsType = 'cache' | 'dynamic' | 'media'

export function memoize<T>(fn: () => T) {
  let value: T | undefined

  return () => {
    if (!value)
      value = fn()

    return value
  }
}

export const getHead = memoize(() => document.querySelector('head')!)

export const getStyldElement = (key: StyleSheetsType, id = -1) => {
  const memoedFn = memoize(() => {
    const head = getHead()
    const cacheSelector = id === -1 ? `style[styld="${key}"]` : `style[styld="${key}"][data-styld-id="${id}"]`

    let cache = head.querySelector<HTMLStyleElement>(cacheSelector)

    if (!cache) {
      cache = document.createElement('style')
      cache.setAttribute('styld', key)

      if (id !== -1)
        cache.setAttribute('data-styld-id', String(id))

      head.appendChild(cache)
    }

    return cache
  })

  return memoedFn
}

export const getStyldCache = getStyldElement('cache')

export const getStyldMedia = getStyldElement('media')

export const getStyldDynamic = (id = -1) => getStyldElement('dynamic', id)()

export const stripNewLineRegex = /(\r\n|\n|\r|\n\t)/g

export function stripNewLine(str: string) {
  return str.replace(stripNewLineRegex, '').trim()
}

export function camelize(s: string): string {
  return s.replace(/-./g, x => x[1].toUpperCase())
}

export function kebabize(str: string): string {
  return str
    .split('')
    .map((letter, idx) => {
      return letter.toUpperCase() === letter
        ? `${idx !== 0 ? '-' : ''}${letter.toLowerCase()}`
        : letter
    })
    .join('')
}

/**
 * Calculate a 32 bit FNV-1a hash
 * Found here: https://gist.github.com/vaiorabbit/5657561
 * Ref.: http://isthe.com/chongo/tech/comp/fnv/
 *
 * @param {string} str the input value
 * @param {boolean} [asString=false] set to true to return the hash value as
 *     8-digit hex string instead of an integer
 * @param {integer} [seed] optionally pass the hash of the previous chunk
 * @returns {integer | string}
 */
export function hash32(str: string, asString = true, seed = 0) {
  /* jshint bitwise:false */
  let i; let l
  let hval = (seed === undefined) ? 0x811C9DC5 : seed

  for (i = 0, l = str.length; i < l; i++) {
    hval ^= str.charCodeAt(i)
    hval += (hval << 1) + (hval << 4) + (hval << 7) + (hval << 8) + (hval << 24)
  }
  if (asString) {
    // Convert to 8 digit hex string
    return (`0000000${(hval >>> 0).toString(16)}`).substr(-8)
  }
  return hval >>> 0
}
