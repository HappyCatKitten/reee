import fs from 'node:fs'
import path from 'node:path'
import { build } from 'esbuild'

const upstream = 'node_modules/three'
const read = (file) => fs.readFileSync(file, 'utf8')
const write = (file, data) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, data)
}
const relative = (file, target) => {
  const spec = path.relative(path.dirname(file), target).replaceAll('\\', '/')
  return spec.startsWith('.') ? spec : './' + spec
}

// Modify only the packaged copy. Unhandled inputs continue into the
// unmodified r187 method body. Fail the build on a changed method signature.
function inject(core, only) {
  const hooks = [
    ['BufferAttribute', 'applyMatrix3( m )', 'transformAttribute(this,m,1,BufferAttribute)'],
    ['BufferAttribute', 'applyMatrix4( m )', 'transformAttribute(this,m,0,BufferAttribute)'],
    ['BufferAttribute', 'applyNormalMatrix( m )', 'transformAttribute(this,m,2,BufferAttribute)'],
    ['BufferAttribute', 'transformDirection( m )', 'transformAttribute(this,m,3,BufferAttribute)'],
    [
      'Box3',
      'setFromBufferAttribute( attribute )',
      'boundAttribute(this,attribute,BufferAttribute,Box3)'
    ],
    ['BufferGeometry', 'computeVertexNormals()', 'vertexNormals(this,BufferAttribute,BufferGeometry)'],
    [
      'BufferGeometry',
      'normalizeNormals()',
      'transformAttribute(this.attributes.normal,null,4,BufferAttribute)'
    ]
  ]
  for (const [name, signature, call] of hooks) {
    if (only && only !== name) continue
    const from = core.indexOf('class ' + name + ' ')
    const marker = '\n\t' + signature + ' {'
    const at = core.indexOf(marker, from)
    const end = core.indexOf('\n}', from)
    if (from < 0 || at < 0 || at > end) throw Error('Missing r187 method ' + signature)
    const offset = at + marker.length
    core =
      core.slice(0, offset) +
      '\n\t\tif ( reeeKernels.' +
      call +
      ' ) return' +
      (name === 'BufferGeometry' ? '' : ' this') +
      ';' +
      core.slice(offset)
  }
  const modules = only === 'Box3' ? "import { BufferAttribute } from '../core/BufferAttribute.js'\n" : ''
  return (
    "// Reee modification: dispatch eligible geometry operations to Rattle.\nimport * as reeeKernels from '" +
    (only ? '../../' : '../') +
    "kernels.mjs'\n" +
    modules +
    core
  )
}

function patchModulo(file) {
  const code = read(file)
  const marker = 'return builder.format( `( ${ a } % ${ b } )`, type, output );'
  if (code.split(marker).length !== 2) throw Error('Missing integer remainder in ' + file)
  const helper = read('src/signed-modulo.js').replace(
    'export function signedModulo',
    'function reeeSignedModulo'
  )
  const dispatch =
    "if ( isGLSL && builder.getComponentType( type ) === 'int' ) return reeeSignedModulo( builder, this, type, output, a, b );"
  write(
    file,
    '// Reee modification: portable GLSL signed remainder.\n' +
      helper +
      '\n' +
      code.replace(marker, dispatch + '\n\t\t\t\t\t' + marker)
  )
}

export async function compatibility() {
  if (JSON.parse(read(upstream + '/package.json')).version !== '0.187.0')
    throw Error('Expected three r187')
  await build({
    entryPoints: ['src/accelerate.js'],
    bundle: true,
    format: 'esm',
    target: 'es2022',
    loader: { '.wasm': 'binary' },
    outfile: 'dist/kernels.mjs'
  })
  // Preserve the module graph so WebGL, WebGPU, TSL and addons use the
  // same constructors. No global prototype patches or extra Three copies.
  fs.cpSync(upstream + '/src', 'dist/src', { recursive: true })
  for (const name of ['BufferAttribute', 'Box3', 'BufferGeometry']) {
    const file = 'dist/src/' + (name === 'Box3' ? 'math/' : 'core/') + name + '.js'
    write(file, inject(read(file), name))
  }
  fs.copyFileSync(upstream + '/LICENSE', 'dist/THREE-LICENSE.txt')
  for (const name of ['core', 'module', 'tsl', 'webgpu', 'webgpu.nodes']) {
    const file = '/build/three.' + name + '.js'
    const code = read(upstream + file)
    write('dist' + file, name === 'core' ? inject(code) : code)
  }
  for (const file of [
    'dist/src/nodes/math/OperatorNode.js',
    'dist/build/three.tsl.js',
    'dist/build/three.webgpu.nodes.js'
  ])
    patchModulo(file)
  for (const [name, ref] of [
    ['reee', 'module'],
    ['webgpu', 'webgpu'],
    ['tsl', 'tsl']
  ]) {
    write('dist/' + name + '.mjs', "export * from './build/three." + ref + ".js'\n")
    write(
      'dist/' + name + '.d.mts',
      "export * from 'three" + (name === 'reee' ? '' : '/' + name) + "'\n"
    )
  }
  write(
    'dist/kernels.d.mts',
    'export function geometryStats(): {transform:number, bounds:number, normals:number, capacity:number, disabled:boolean}\nexport function enableGeometry(enabled?:boolean):void\n'
  )
  const modules = {
    three: 'dist/reee.mjs',
    'three/webgpu': 'dist/webgpu.mjs',
    'three/tsl': 'dist/tsl.mjs',
    'three/addons': 'dist/examples/jsm/Addons.js'
  }
  for (const file of fs.readdirSync(upstream + '/examples/jsm', { recursive: true })) {
    const source = upstream + '/examples/jsm/' + file
    if (!fs.statSync(source).isFile()) continue
    const dest = 'dist/examples/jsm/' + file
    if (!file.endsWith('.js')) {
      write(dest, fs.readFileSync(source))
      continue
    }
    const code = read(source).replace(
      /(\bfrom\s*|\bimport\s*\(\s*)(['"])(three(?:\/[^'"]*)?)\2/g,
      (match, prefix, q, id) => {
        const target =
          modules[id] ?? (id.startsWith('three/addons/') ? 'dist/examples/jsm/' + id.slice(13) : null)
        if (!target) throw Error('Unknown import ' + id)
        return prefix + q + relative(dest, target) + q
      }
    )
    write(dest, code)
    const dts = 'node_modules/@types/three/examples/jsm/' + file.replace(/\.js$/, '.d.ts')
    if (fs.existsSync(dts)) {
      const spec = 'three/examples/jsm/' + file
      write(
        dest.replace(/\.js$/, '.d.ts'),
        "export * from '" +
          spec +
          "'\n" +
          (/export default/.test(read(dts)) ? "export {default} from '" + spec + "'\n" : '')
      )
    }
  }
  for (const file of fs.readdirSync('dist/src', { recursive: true })) {
    if (
      file.endsWith('.js') &&
      fs.existsSync('node_modules/@types/three/src/' + file.replace(/\.js$/, '.d.ts'))
    ) {
      const spec = 'three/src/' + file
      const dts = read('node_modules/@types/three/src/' + file.replace(/\.js$/, '.d.ts'))
      write(
        'dist/src/' + file.replace(/\.js$/, '.d.ts'),
        "export * from '" +
          spec +
          "'\n" +
          (/export default/.test(dts) ? "export {default} from '" + spec + "'\n" : '')
      )
    }
  }
  const opts = {
    entryPoints: ['dist/reee.mjs'],
    bundle: true,
    target: 'es2022',
    legalComments: 'inline'
  }
  await build({ ...opts, format: 'cjs', platform: 'node', outfile: 'dist/reee.cjs' })
  await build({
    ...opts,
    format: 'esm',
    outfile: 'dist/reee-standalone.mjs',
    minify: true,
    keepNames: true
  })
}
