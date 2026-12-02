import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import pluginSecurity from 'eslint-plugin-security'

export default tseslint.config(
  { ignores: ['dist/**', 'node_modules/**'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  pluginSecurity.configs.recommended,
  { files: ['cli.mjs'], languageOptions: { globals: { process: 'readonly', console: 'readonly' } } },
)
