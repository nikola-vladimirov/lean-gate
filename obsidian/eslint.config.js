import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import pluginSecurity from 'eslint-plugin-security'

// The same checks as core/eslint.config.js (the owner's Node guard asks for them), run on the plugin's own files.
export default tseslint.config(
  { ignores: ['main.js', 'node_modules/**'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  pluginSecurity.configs.recommended,
  { files: ['*.mjs'], languageOptions: { globals: { process: 'readonly', console: 'readonly' } } },
)
