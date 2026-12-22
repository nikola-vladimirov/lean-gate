// A note imported into the bundle is its text (esbuild.config.mjs loads .md so).
declare module '*.md' { const text: string; export default text }
