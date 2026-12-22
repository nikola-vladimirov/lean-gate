import esbuild from 'esbuild'
import { copyFileSync, mkdirSync, readdirSync, readFileSync, watch, writeFileSync } from 'node:fs'
import { builtinModules } from 'node:module'

// The plugin is one file, main.js, as Obsidian loads it. `npm run dev` rebuilds on every save; `production` builds once.
// Production is not minified: main.js is kept in the repo, so a reader can follow it and a change shows in a diff.
const production = process.argv[2] === 'production'
// LEAN_OUT: another folder to build into, so several people can build from one checkout.
const out = process.env.LEAN_OUT ?? '.'

// styles.css is built too, from styles/*.css in name order.
const styles = () => {
  const parts = readdirSync('styles').filter(f => f.endsWith('.css')).sort()
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- security-ok: the names come from reading our own styles folder
  const text = parts.map(f => readFileSync(`styles/${f}`, 'utf8').trimEnd()).join('\n\n')
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- security-ok: the build's own output folder
  writeFileSync(`${out}/styles.css`, `/* Built from styles/*.css by esbuild: run npm run build in obsidian/. Do not edit by hand. */\n\n${text}\n`)
}
// eslint-disable-next-line security/detect-non-literal-fs-filename -- security-ok: the build's own output folder
mkdirSync(out, { recursive: true })
styles()
if (out !== '.') copyFileSync('manifest.json', `${out}/manifest.json`)

const context = await esbuild.context({
  entryPoints: ['main.ts'],
  bundle: true,
  external: ['obsidian', 'electron', '@codemirror/*', '@lezer/*', ...builtinModules],
  format: 'cjs',
  target: 'es2020',
  // A note imported from skills/ is its text, so the chat sends the same words the plugin's skills hold.
  loader: { '.md': 'text' },
  logLevel: 'info',
  sourcemap: production ? false : 'inline',
  treeShaking: true,
  outfile: `${out}/main.js`,
  banner: { js: '/* Built from main.ts by esbuild: run npm run build in obsidian/. Do not edit by hand. */' },
})

if (production) {
  await context.rebuild()
  await context.dispose()
} else {
  await context.watch()
  watch('styles', styles)
}
