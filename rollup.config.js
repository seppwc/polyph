import path from 'path'
import ts from 'rollup-plugin-ts'
import { terser } from 'rollup-plugin-terser'

import json from '@rollup/plugin-json'

if (!process.env.TARGET)
  throw new Error('TARGET package must be specified via --environment flag.')

// const masterVersion = require('./package.json').version;

const packagesDir = path.resolve(__dirname, 'packages')
const packageDir = path.resolve(packagesDir, process.env.TARGET)
const resolve = p => path.resolve(packageDir, p)
const pkg = require(resolve('package.json'))
const packageOptions = pkg.buildOptions || {}
const name = packageOptions.filename || path.basename(packageDir)

const outputConfigs = {
  es: {
    file: resolve(`dist/index.${name}.js`),
    format: 'es',
  },

  cjs: {
    file: resolve(`dist/index.${name}.cjs.js`),
    format: 'cjs',
  },

}

const formats = ['es', 'cjs']

function createConfig(output, checkTS) {
  const tsPlugin = ts({
    transpiler: 'typescript',
    tsconfig: resolvedConfig => ({
      ...resolvedConfig,
      sourceMap: process.env.sourceMap,
      declaration: checkTS,
      declarationMap: false,
    }),
  })

  return {
    input: resolve('src/index.ts'),
    output,
    plugins: [
      json({
        namedExports: false,
      }),
      tsPlugin,
      terser(),
    ],
  }
}

export default formats.map((format, i) => createConfig(outputConfigs[format], !i))
