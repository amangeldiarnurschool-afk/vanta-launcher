import { build } from 'esbuild'
import { rm, readFile, writeFile } from 'node:fs/promises'

await rm('out/main', { recursive: true, force: true })
await build({
  entryPoints: ['electron/main.ts', 'electron/preload.ts', 'electron/discovery.ts'],
  bundle:true,
  outdir:'out/main',
  outExtension:{'.js':'.cjs'},
  platform:'node',
  target:'node24',
  format:'cjs',
  external:['electron','adm-zip'],
  logLevel:'info'
})

const licenses = [
  'react', 'react-dom', 'scheduler', 'adm-zip', 'lucide-react',
  '@fontsource-variable/inter', '@fontsource-variable/unbounded',
  'framer-motion', 'motion-dom', 'motion-utils', 'tslib'
]
const notices = await Promise.all(licenses.map(async name => {
  const extension = name.includes('motion') ? '.md' : name === 'tslib' ? '.txt' : ''
  const text = await readFile('node_modules/' + name + '/LICENSE' + extension, 'utf8')
  return name + '\n\n' + text
}))
await writeFile('out/THIRD_PARTY_NOTICES.txt', notices.join('\n\n' + '-'.repeat(72) + '\n\n'))
