import esbuild from 'esbuild'
import { builtinModules } from 'node:module'

// The plugin is one file, main.js, as Obsidian loads it. `npm run dev` rebuilds on every save; `production` builds once.
// Production is not minified: main.js is kept in the repo, so a reader can follow it and a change shows in a diff.
const production = process.argv[2] === 'production'

const context = await esbuild.context({
  entryPoints: ['main.ts'],
  bundle: true,
  external: ['obsidian', 'electron', '@codemirror/*', '@lezer/*', ...builtinModules],
  format: 'cjs',
  target: 'es2020',
  logLevel: 'info',
  sourcemap: production ? false : 'inline',
  treeShaking: true,
  // LEAN_OUT: another folder to build into, so several people can build from one checkout.
  outfile: `${process.env.LEAN_OUT ?? '.'}/main.js`,
  banner: { js: '/* Built from main.ts by esbuild: run npm run build in obsidian/. Do not edit by hand. */' },
})

if (production) {
  await context.rebuild()
  await context.dispose()
} else {
  await context.watch()
}
