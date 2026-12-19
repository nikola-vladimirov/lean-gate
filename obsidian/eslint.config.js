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
  // Obsidian drives a view through open, close, load and unload (open attaches it and runs onOpen); a pane member of that name replaces
  // them and leaves the pane blank.
  {
    files: ['*.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'ClassDeclaration[superClass.name=/^(ItemView|Pane)$/] > ClassBody > :matches(MethodDefinition, PropertyDefinition)[key.name=/^(open|close|load|unload)$/]',
          message: 'Obsidian uses this name to run the view. Pick another name.',
        },
      ],
    },
  },
)
