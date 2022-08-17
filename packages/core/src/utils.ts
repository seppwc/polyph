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
