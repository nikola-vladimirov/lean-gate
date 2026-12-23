// 4.0 P8 batch 4: `lean-gate audit wporg [plugin folder or release zip]`, ported from bin/lib/wporg.sh. One pass over the release package
// for what the WordPress.org plugin review team sends back: the 18 detailed plugin guidelines (G1 to G18) and the review emails'
// common issues (enqueue, sanitizing, nonces, file locations, external services, translations, dev files, outdated libraries).
// Read-only and heuristic: each line is something to read, not proof. The rules and their sources:
// skills/lean-gate/reference/wp-plugin-handbook.md. A zip is unpacked into a temporary folder (unzip, else bsdtar, never a shell)
// that is removed when the command ends, however it ends; Composer runs only on a plugin folder, never on an unpacked zip.
import { Buffer } from 'node:buffer'
import { closeSync, fstatSync, mkdtempSync, openSync, readFileSync, readSync, readdirSync, rmSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { zipEnd } from './dist/health.js'
import { findExecutable, searchPath } from './phpcs-cli.mjs'
import { isFile, records, walk } from './audit-cli.mjs'
import { isCredentials, notChecked } from './shell-helpers.mjs'

class Stop extends Error {}
const byBytes = (a, b) => Buffer.from(a).compare(Buffer.from(b))
const read = file => {
  try {
    return readFileSync(file, 'utf8')
  } catch {
    return undefined
  }
}
const entriesOf = dir => {
  try {
    return readdirSync(dir, { withFileTypes: true })
  } catch {
    return []
  }
}
const isDir = p => {
  try {
    return statSync(p).isDirectory()
  } catch {
    return false
  }
}
const GPL_OK = /GPL|MIT|Expat|BSD|ISC|Apache|MPL|Zlib|Unlicense|CC0|Artistic|WTFPL|PHP-3|Public Domain/i
const TRADEMARK = /^(wordpress|woocommerce|woo|gutenberg|jetpack|akismet|bbpress|buddypress|google|gmail|youtube|facebook|instagram|whatsapp|meta|twitter|tiktok|linkedin|pinterest|telegram|discord|amazon|apple|microsoft|paypal|stripe|shopify|ebay|etsy|aliexpress|temu|elementor|divi|yoast|mailchimp|zoom|slack|openai|chatgpt|anthropic|cloudflare|contact-form-7|wpforms|gravity-forms|advanced-custom-fields|acf)(-|$)/
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// ---- Line checks on the plugin's own PHP and JS (vendor is third-party code: only its files, licenses and versions are judged)

// The findings of one file, "file:line: what". `uploadsAny` is whether any file of the plugin resolves the uploads folder.
export function lineFindings(text, lang, rel, uploadsAny) {
  const lines = text.split('\n')
  if (lines[lines.length - 1] === '') lines.pop()
  // First pass: facts about the whole file (every line, comments too).
  let cli = false
  let upl = false
  let noticesOk = false
  for (const l of lines) {
    if (/WP_CLI/.test(l)) cli = true
    if (/wp_upload_dir/.test(l)) upl = true
    if (/is-dismissible|get_current_screen|\$hook_suffix|\$pagenow|\$_GET\[["']page["']\]|dismiss/.test(l)) noticesOk = true
  }
  // A write is judged when the plugin never resolves uploads, a WP-CLI file never does (a user-given path), or the path is named on the line.
  const loose = !uploadsAny || (cli && !upl)
  const out = []
  const done = new Set()
  lines.forEach((raw, index) => {
    const l = raw.replace(/\r$/, '')
    const i = index + 1
    const at = msg => out.push(`${rel}:${i}: ${msg}`)
    const once = (key, msg) => {
      if (done.has(key)) return
      done.add(key)
      at(msg)
    }
    if (/^[ \t]*(\/\/|#|\*|\/\*)/.test(l)) return
    if (/wp_enqueue_code_editor|wp\.codeEditor|CodeMirror|ScssPhp|scssphp|Less_Parser|->compileString[ \t]*\(/.test(l)) once('editor', 'code editor or CSS compiler: wp.org forbids saving user CSS, JS or PHP; ask for values in fields and generate the code, or keep it out of the wp.org build')
    // G4: obfuscated code.
    const hex = (l.match(/\\x[0-9a-fA-F][0-9a-fA-F]/g) ?? []).length
    if (/eval[ \t]*\([ \t]*(base64_decode|gzinflate|gzuncompress|str_rot13|strrev|hex2bin)|eval\(function\(p,a,c,k,e/.test(l) || hex >= 20) once('obf', 'G4: obfuscated or packed code: ship readable code (minified JS is fine with its source)')
    // G5: features locked behind a licence, a trial or a quota.
    if (/(is_pro|is_premium|has_pro|is_license_(valid|active)|license_is_valid|trial_(days|ends|expired|remaining|period)|days_left_in_trial)[ \t]*\(/.test(l)) once('trial', 'G5: feature gated on a licence or trial: no locked or expiring features on wp.org; put paid code in a separate add-on')
    // G7: tracking without opt-in.
    if (/telemetry|usage[_-]tracking|google-analytics\.com|googletagmanager\.com|gtag[ \t]*\(|hotjar|mixpanel|api\.segment\.io|sentry\.io|posthog/.test(l)) once('track', 'G7: tracking or telemetry: only after explicit opt-in (off by default), documented in readme.txt')
    // G8: code, updates or installs from outside WordPress.org; CDN assets; admin iframes.
    if (/pre_set_site_transient_update_plugins|site_transient_update_plugins|plugins_api|Puc_v[0-9]|PucFactory|Plugin_Upgrader|Theme_Upgrader|upgrader_pre_download/.test(l)) once('update', 'G8: updates or installs from outside WordPress.org: wp.org plugins update only through wp.org')
    if (/wp_(enqueue|register)_(script|style)[ \t]*\(.*["'](https?:)?\/\/|<script[^>]+src=["'](https?:)?\/\/|<link[^>]+href=["'](https?:)?\/\//.test(l) && !/fonts\.(googleapis|gstatic|bunny)|plugins_url|plugin_dir_url|get_template_directory_uri|get_stylesheet_directory_uri|admin_url|home_url|site_url|includes_url/.test(l)) at('G8: JS or CSS from a CDN: bundle it in the plugin (fonts and a documented service own scripts are the only exceptions)')
    if (lang === 'php' && /<iframe/.test(l)) once('iframe', 'G8: iframe: admin pages may not be framed from a service (use its API); front-end embeds of a documented service are fine')
    // G9: using the visitor or server without permission.
    if (/coinhive|coin-hive|cryptonight|coinimp|webminepool|crypto-loot/.test(l)) at('G9: crypto mining: never')
    // G10: credits on the public site.
    if (/[Pp]owered [Bb]y/.test(l)) once('credit', 'G10: credit or Powered by link: on the public site it must be an opt-in setting, off by default')
    // G11: notices that hijack the dashboard.
    if (/add_action[ \t]*\([ \t]*["'](admin_notices|all_admin_notices|network_admin_notices)["']/.test(l) && !noticesOk) once('notice', 'G11: admin notice on every screen: make it dismissible (is-dismissible plus a stored dismissal) or show it only on the plugin screens')
    if (/remove_all_actions[ \t]*\([ \t]*["'](admin_notices|all_admin_notices)["']/.test(l)) at('G11: removes every other plugin notice: hide only your own')
    if (lang === 'js') return
    // Plugin Handbook common review issues.
    if (/<<<[ \t]*["']?[A-Za-z_]/.test(l)) once('heredoc', 'HEREDOC or NOWDOC: reviewers reject it (escaping cannot be checked); build the string with escaped parts')
    if (/<\?([ \t]|$)/.test(l)) at('short open tag: use <?php')
    if (/(^|[^a-z_])_ex?[ \t]*\(|echo[ \t]+(__|_x|_n|esc_url_raw)[ \t]*\(/.test(l)) at('translated or raw text echoed unescaped: esc_html_e(), esc_html__(), esc_attr__() (or esc_url() for URLs)')
    if (/(^|[^a-z_])(__|_e|_x|_n|esc_html__|esc_attr__|esc_html_e|esc_attr_e)[ \t]*\([ \t]*\$/.test(l)) at('gettext with a variable as the text: translation tools need a literal string (and a literal text domain)')
    if (/foreach[ \t]*\([ \t]*\$_(POST|GET|REQUEST)[ \t]+as|array_map[ \t]*\(.*\$_(POST|GET|REQUEST)[ \t]*\)/.test(l) && !/sanitize_|map_deep/.test(l)) at('whole request array processed: read only the fields you need, each with its own sanitize_* function')
    if (/curl_(init|exec|setopt)[ \t]*\(/.test(l)) once('curl', 'raw cURL: use the HTTP API (wp_remote_get, wp_remote_post, wp_safe_remote_get)')
    if (/ini_set[ \t]*\([ \t]*["'](memory_limit|max_execution_time|display_errors)|date_default_timezone_set[ \t]*\(|(^|[^a-z_>])(error_reporting|set_time_limit)[ \t]*\(/.test(l)) at('changes global PHP settings for the whole site: leave them to the host and WordPress')
    if (/^function[ \t]+(wp_|__|_)[A-Za-z0-9_]*[ \t]*\(/.test(l)) at('function name uses a prefix WordPress reserves (wp_, _ or __): prefix it with the plugin slug')
    if (/(^|[^a-z_])(activate_plugins?|deactivate_plugins)[ \t]*\(/.test(l)) once('plugins', 'activates or deactivates plugins: never change other plugins state; show a notice with the dependency instead (Requires Plugins header)')
    if (/ALLOW_UNFILTERED_UPLOADS/.test(l)) at('ALLOW_UNFILTERED_UPLOADS: never; allow file types with the upload_mimes filter')
    if (/register_setting[ \t]*\([ \t]*["'][^"']+["'][ \t]*,[ \t]*["'][^"']+["'][ \t]*\)/.test(l)) at('register_setting without a sanitize_callback: pass array( "sanitize_callback" => ... )')
    if (/<(script|style)([ \t>]|$)/.test(l) && !/ld\+json|text\/(template|html|x-template)/.test(l)) at('inline <script> or <style> printed: use wp_enqueue_script/style, wp_add_inline_script or wp_add_inline_style')
    if (/wp_verify_nonce[ \t]*\(/.test(l) && /\$_|\$[a-zA-Z_]+\[/.test(l) && !/sanitize_text_field|sanitize_key/.test(l)) at('nonce reaches wp_verify_nonce unsanitized: wp_verify_nonce( sanitize_text_field( wp_unslash( $_POST["x"] ) ), ... )')
    if ((/wp_unslash[ \t]*\([ \t]*\$_(POST|GET|REQUEST|COOKIE)[ \t]*\)/.test(l) || /=[ \t]*\$_(POST|GET|REQUEST|COOKIE)[ \t]*;/.test(l)) && !/map_deep|sanitize_/.test(l)) at('whole request array copied unsanitized: read each field with its own sanitize_* function')
    if (/json_decode[ \t]*\(/.test(l) && /\$_(POST|GET|REQUEST|COOKIE|SERVER)/.test(l) && !/map_deep|sanitize_/.test(l)) at('json_decode on request data does not sanitize: sanitize in the same statement, e.g. map_deep( json_decode( ... ), "sanitize_text_field" )')
    if (/file_put_contents[ \t]*\(|->put_contents[ \t]*\(|fopen[ \t]*\(.*["'][waxc]b?\+?["']|(^|[^a-z_])(mkdir|wp_mkdir_p|copy|move_uploaded_file)[ \t]*\(/.test(l)) {
      if (loose || /__DIR__|__FILE__|plugin_dir_path|WP_PLUGIN_DIR|ABSPATH|WP_CONTENT_DIR|get_template_directory|get_stylesheet_directory|\$assoc_args|\$args\[/.test(l)) at('writes a file outside uploads: write only under wp_upload_dir()["basedir"] . "/<plugin-slug>/" (never the plugin folder, wp-content root or a user-given path); prefer options')
    }
  })
  return out
}

// Hosts the plugin's own code links to or calls, each with where it first appears in this file: [host, "file:line"]. Each must be in
// the readme's == External services == section (G6, G7).
export function hostsOf(text, rel) {
  const found = []
  const seen = new Set()
  records(text).forEach((l, index) => {
    if (/^[ \t]*(\/\/|#|\*|\/\*)/.test(l) || /(Plugin|Author|Update) URI:/.test(l) || /xmlns/.test(l)) return
    for (const m of l.matchAll(/https?:\/\/[A-Za-z0-9.-]+\.[A-Za-z]+/g)) {
      const host = m[0].toLowerCase().replace(/^https?:\/\//, '')
      if (/(^|\.)(wordpress\.org|w\.org|gnu\.org|w3\.org|schema\.org|openxmlformats\.org|purl\.org|example\.(com|org|net)|localhost|test)$/.test(host) || seen.has(host)) continue
      seen.add(host)
      found.push([host, `${rel}:${index + 1}`])
    }
  })
  return found
}

// A header value from a plugin file or readme.txt ("Version: 1.2" -> 1.2), or empty.
export function fieldOf(text, name) {
  const re = new RegExp(`^[\\s/*#@]*${escapeRe(name)}:\\s*(.*)$`)
  for (const line of text.replace(/\r/g, '').split('\n')) {
    const m = re.exec(line)
    if (m !== null) return (m[1] ?? '').replace(/\s+$/, '')
  }
  return ''
}

// The bundled Composer libraries of vendor/composer/installed.json: [name, version, license]. The file is read line by line, as
// the shell version did, so a package without a version or license still lists.
export function composerLibs(text) {
  const libs = []
  let n = ''
  let v = ''
  let lic = ''
  let inLicense = false
  const flush = () => {
    if (n !== '') libs.push([n, v, lic])
    n = ''
  }
  for (const l of records(text)) {
    if (/"name"[ \t]*:[ \t]*"[^"]*\/[^"]*"/.test(l)) {
      flush()
      n = l.replace(/.*"name"[ \t]*:[ \t]*"/, '').replace(/".*/, '')
      v = ''
      lic = ''
    }
    if (/"version"[ \t]*:/.test(l) && n !== '' && v === '') v = l.replace(/.*"version"[ \t]*:[ \t]*"/, '').replace(/".*/, '')
    if (/"license"[ \t]*:/.test(l) && n !== '') inLicense = true
    if (inLicense) {
      for (const m of l.replace(/.*"license"[ \t]*:/, '').matchAll(/"([A-Za-z0-9.+ -]+)"/g)) lic += `${lic === '' ? '' : '/'}${m[1] ?? ''}`
      if (/\]/.test(l) || (/"license"/.test(l) && !/\[/.test(l))) {
        inLicense = false
        flush()
      }
    }
  }
  flush()
  return libs
}

// ---- The package: a folder, or a zip unpacked into a temporary one

const LIB_NAMES = /^(jquery\.js|jquery\.min\.js|jquery-[0-9].*\.js|jquery-ui.*\.js|jquery-migrate.*\.js|react\.production.*\.js|react-dom.*\.js|lodash.*\.js|underscore.*\.js|backbone.*\.js|moment\.js|moment\.min\.js|masonry.*\.js|imagesloaded.*\.js|hoverintent.*\.js|phpmailer\.php|simplepie\.php|class-phpass\.php|passwordhash\.php|pclzip.*\.php|getid3\.php)$/i
const CORE_LIBS = /^(phpmailer\/phpmailer|simplepie\/simplepie|rmccue\/requests|paragonie\/sodium_compat|paragonie\/random_compat|james-heinrich\/getid3)$/
const DEV_NAME = /^(\..+|__MACOSX|node_modules|bower_components|tests|test|__tests__|phpunit\.xml.*|.*\.log|.*\.sql|.*\.zip|Thumbs\.db)$/

// Every entry under `root` in the order find lists them, as paths relative to it. `visit(rel, entry)` says whether to go into a
// folder; links are not followed.
function crawl(root, visit) {
  const go = (dir, prefix) => {
    for (const e of entriesOf(dir)) {
      const rel = `${prefix}${e.name}`
      if (visit(rel, e) && e.isDirectory() && !isCredentials(e.name)) go(join(dir, e.name), `${rel}/`)
    }
  }
  go(root, '')
}

// What the zip says it unpacks to, from its own central directory; undefined when it cannot be read that way.
export function zipUnpackedSize(file) {
  const fd = openSync(file, 'r')
  try {
    const size = fstatSync(fd).size
    const tail = Buffer.alloc(Math.min(size, 131072))
    readSync(fd, tail, 0, tail.length, size - tail.length)
    const end = zipEnd(tail)
    if (end === undefined || end.cdOffset + end.cdSize > size || end.cdSize > 1 << 29) return undefined
    const cd = Buffer.alloc(end.cdSize)
    let got = 0
    while (got < cd.length) {
      const n = readSync(fd, cd, got, cd.length - got, end.cdOffset + got)
      if (n < 1) return undefined
      got += n
    }
    let total = 0
    for (let pos = 0; pos + 46 <= cd.length && cd.readUInt32LE(pos) === 0x02014b50;) {
      let bytes = cd.readUInt32LE(pos + 24)
      const nameLen = cd.readUInt16LE(pos + 28)
      const extraLen = cd.readUInt16LE(pos + 30)
      const commentLen = cd.readUInt16LE(pos + 32)
      if (bytes === 0xffffffff) {
        // ZIP64: the real size is the first value of the 0x0001 extra field.
        for (let x = pos + 46 + nameLen; x + 4 <= pos + 46 + nameLen + extraLen;) {
          const id = cd.readUInt16LE(x)
          const len = cd.readUInt16LE(x + 2)
          if (id === 0x0001 && len >= 8) bytes = Number(cd.readBigUInt64LE(x + 4))
          x += 4 + len
        }
      }
      total += bytes
      pos += 46 + nameLen + extraLen + commentLen
    }
    return total
  } finally {
    closeSync(fd)
  }
}

// Unpacks a zip with unzip, else bsdtar (tar.exe in Windows 10 and later reads zips); false when neither could.
function unpack(zip, into) {
  const tools = [['unzip', ['-q', zip, '-d', into]]]
  const tars = process.platform === 'win32' ? [join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), 'tar'] : ['bsdtar', 'tar']
  for (const t of tars) tools.push([t, ['-xf', zip, '-C', into]])
  return tools.some(([tool, args]) => spawnSync(tool, args, { stdio: 'ignore', shell: false, windowsHide: true, timeout: 600000 }).status === 0)
}

// Composer's outdated list for a plugin folder, as "name current latest" lines; none when Composer is not here. On Windows its
// launcher is a .bat, which cannot start without a shell, so composer.phar runs through php instead.
function outdated(dir) {
  const pathEnv = searchPath()
  const composer = findExecutable('composer', pathEnv)
  if (composer === undefined) return []
  let command = composer
  let lead = []
  if (process.platform === 'win32' && !/\.exe$/i.test(composer)) {
    const phar = join(dirname(composer), 'composer.phar')
    const php = findExecutable('php', pathEnv)
    if (php === undefined || !isFile(phar)) return []
    command = php
    lead = [phar]
  }
  const run = spawnSync(command, [...lead, '--no-plugins', 'outdated', '--locked', '--direct', '--no-dev', '--no-interaction'], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], shell: false, windowsHide: true, timeout: 120000, env: { ...process.env, PATH: pathEnv } })
  return (run.stdout ?? '').split('\n').map(l => l.replace(/\r$/, '')).filter(l => /^[a-z0-9_.-]+\//.test(l)).map(l => `outdated library: ${l}`)
}

// Readme, header, license, version and package checks. `main` is the main plugin file (a name in the plugin root, or undefined).
function meta(dir, main, folderSlug) {
  const out = []
  const mainText = main === undefined ? '' : read(join(dir, main)) ?? ''
  let name = ''
  let ver = ''
  if (main === undefined) out.push('plugin: no PHP file in the root with a Plugin Name: header')
  else {
    name = fieldOf(mainText, 'Plugin Name')
    ver = fieldOf(mainText, 'Version')
    const lic = fieldOf(mainText, 'License')
    const td = fieldOf(mainText, 'Text Domain')
    // G1: GPL-compatible license, declared.
    if (lic === '') out.push(`${main}: G1: no License: header (use GPLv2 or later, with License URI:)`)
    else if (!GPL_OK.test(lic)) out.push(`${main}: G1: License: ${lic} is not GPL-compatible`)
    if (ver === '') out.push(`${main}: G15: no Version: header`)
    if (td === '') out.push(`${main}: no Text Domain: header (it must equal the plugin slug)`)
    // A version constant in the main file must follow the header.
    const skip = /define\([ \t\r\n]*['"]([A-Z0-9_]*(PHP|MIN|REQUIRE|DB|TESTED|API|SCHEMA|REST)[A-Z0-9_]*|(WP|WC)_[A-Z0-9_]*|[A-Z0-9_]*_(WP|WC)_[A-Z0-9_]*)['"]/
    let constant = ''
    for (const l of records(mainText)) {
      if (skip.test(l)) continue
      const m = /.*define\([ \t]*['"][A-Z0-9_]*VERSION['"][ \t]*,[ \t]*['"]([^'"]*)['"]/.exec(l)
      if (m !== null) {
        constant = m[1] ?? ''
        break
      }
    }
    if (constant !== '' && ver !== '' && constant !== ver) out.push(`${main}: G15: version constant ${constant} does not match Version: ${ver}`)
    // G17: trademarks and project names may not start the slug or the name; the slug may never contain wordpress.
    const slug = td === '' ? folderSlugOf(dir) : td
    if (/wordpress/i.test(slug)) out.push(`plugin slug ${slug}: G17: may not contain wordpress`)
    if (/plugin/i.test(slug)) out.push(`plugin slug ${slug}: avoid the word plugin in the slug (Developer FAQ)`)
    if (main.replace(/\.php$/, '') !== slug) out.push(`${main}: main file name should be the slug: ${slug}.php`)
    if (isDir(join(dir, 'vendor')) && !isFile(join(dir, 'composer.json'))) out.push('vendor/: shipped without composer.json; include it so the libraries and licenses can be checked')
    if (TRADEMARK.test(slug.toLowerCase())) out.push(`plugin slug ${slug}: G17: starts with a trademark or project name: use "<Your Name> for <Brand>" unless you own the brand`)
    if (TRADEMARK.test(name.replace(/[A-Z ]/g, c => (c === ' ' ? '-' : c.toLowerCase())))) out.push(`Plugin Name: ${name}: G17: starts with a trademark or project name: put it after for, with or using`)
    if (td !== '' && folderSlug !== '' && td !== folderSlug) out.push(`${main}: Text Domain ${td} does not match the plugin folder ${folderSlug}`)
  }
  const readmeText = read(join(dir, 'readme.txt'))
  if (readmeText === undefined || !isFile(join(dir, 'readme.txt'))) {
    out.push('readme.txt: missing')
    return out
  }
  const readme = readmeText.replace(/\r/g, '')
  const rlines = readmeText.split('\n')
  const st = fieldOf(readme, 'Stable tag')
  const rlic = fieldOf(readme, 'License')
  const tags = fieldOf(readme, 'Tags')
  for (const f of ['Contributors', 'Tags', 'Requires at least', 'Tested up to', 'Requires PHP', 'Stable tag', 'License']) {
    if (fieldOf(readme, f) === '') out.push(`readme.txt: no ${f}: field`)
  }
  // G3 and G15: the directory serves the Stable tag; it must be the current version, with a changelog entry.
  if (Buffer.byteLength(readmeText) > 10240) out.push('readme.txt: over 10 KB; move the long changelog to changelog.txt and keep the latest versions')
  for (const f of ['Tested up to', 'Requires at least', 'Requires PHP']) {
    const v = fieldOf(readme, f)
    if (v !== '' && !/^[0-9]+(\.[0-9]+){0,2}$/.test(v)) out.push(`readme.txt: ${f}: ${v} is not a plain version number`)
  }
  if (st === 'trunk') out.push('readme.txt: G3: Stable tag: trunk; point it at the released version tag')
  if (st !== '' && ver !== '' && st !== 'trunk' && st !== ver) out.push(`readme.txt: G15: Stable tag ${st} does not match the plugin Version: ${ver}`)
  if (ver !== '' && !readme.split('\n').some(l => new RegExp(`^=+\\s*v?${escapeRe(ver)}(\\s|=|$)`).test(l))) out.push(`readme.txt: G15: no == Changelog == entry for ${ver}`)
  if (rlic !== '' && !GPL_OK.test(rlic)) out.push(`readme.txt: G1: License: ${rlic} is not GPL-compatible`)
  // G12: at most 5 tags, none repeated; disclosed, direct affiliate links only.
  const tagList = tags.split(',').map(t => t.trim()).filter(t => t !== '')
  if (tagList.length > 5) out.push(`readme.txt: G12: ${tagList.length} tags; the directory uses the first 5 and more is spam`)
  const lower = tagList.map(t => t.toLowerCase())
  if (new Set(lower).size < lower.length) out.push('readme.txt: G12: a tag is repeated')
  const hits = (re, max, text) => rlines.flatMap((l, i) => (re.test(l) ? [`readme.txt:${i + 1}: ${text}`] : [])).slice(0, max)
  out.push(...hits(/[?&](ref|aff|affid|affiliate)=|\/go\/|bit\.ly\/|tinyurl\.com|goo\.gl\//i, 3, 'G12: affiliate or short link: disclose it and link straight to the service'))
  // G9: no promise of legal compliance.
  out.push(...hits(/(gdpr|ccpa|ada|wcag|hipaa|pci)[- ]?compliant|guarantee[sd]? (legal )?compliance|fully compliant|legally compliant|100% compliant/i, 3, 'G9: promises legal compliance; say it helps with, not that it guarantees'))
  // G16: complete, no placeholders.
  out.push(...hits(/lorem ipsum|coming soon/i, 2, 'G16: placeholder text; submit a complete plugin'))
  const rname = readme.split('\n').map(l => /^===\s*(.*\S)\s*===\s*$/.exec(l)?.[1]).find(m => m !== undefined) ?? ''
  if (name !== '' && rname !== '' && rname !== name) out.push(`readme.txt: plugin name "${rname}" differs from Plugin Name: "${name}"`)
  // Short description: the first text line after the header block, at most 150 characters.
  let body = false
  let short = ''
  readme.split('\n').some((l, i) => {
    if (i > 0 && !body && /^[ \t]*$/.test(l)) {
      body = true
      return false
    }
    if (body && /[^ \t]/.test(l)) {
      short = l
      return true
    }
    return false
  })
  if (Array.from(short).length > 150) out.push(`readme.txt: short description is ${Array.from(short).length} characters; the directory cuts it at 150`)
  // G4: minified JS needs its source in the package or a link to it in the readme.
  const minified = walk(dir, n => n.endsWith('.js'), skipNames)
    .filter(f => !(f.endsWith('.min.js') && isFile(join(dir, `${f.slice(0, -7)}.js`))))
    .filter(f => (read(join(dir, f)) ?? '').split('\n').some(l => l.length > 5000)).slice(0, 5)
  if (minified.length > 0 && !/source|github\.com|gitlab\.com|bitbucket\.org/i.test(readme)) out.push(`G4: minified JS with no source in the package and no source link in readme.txt: ${minified.map(f => `${f} `).join('')}`)
  return out
}
const folderSlugOf = dir => dir.replace(/\\/g, '/').replace(/\/+$/, '').replace(/.*\//, '')
// What the plugin scan leaves out: version control, dependencies, vendor (third-party code), a Mac zip's resource folder, hidden names.
const skipNames = name => name === '.git' || name === 'node_modules' || name === 'vendor' || name === '__MACOSX' || /^\..+/.test(name)

// ---- The command

function audit(src) {
  const cleanup = []
  let tmp
  const finish = () => {
    for (const f of cleanup.splice(0)) f()
  }
  process.once('exit', finish)
  process.once('SIGINT', () => process.exit(130))
  process.once('SIGTERM', () => process.exit(143))
  try {
    let dir
    if (isFile(src) && src.endsWith('.zip')) {
      const limit = Number(process.env.WPORG_ZIP_MAX ?? 104857600)
      const size = zipUnpackedSize(src)
      if (size !== undefined && size > limit) throw new Stop(`audit wporg: ${src} unpacks to ${size} bytes, over the 100 MB limit`)
      tmp = mkdtempSync(join(tmpdir(), 'lean-gate-wporg-'))
      cleanup.push(() => rmSync(tmp, { recursive: true, force: true }))
      if (!unpack(src, tmp)) throw new Stop(`audit wporg: cannot unzip ${src} (needs unzip or bsdtar)`)
      dir = tmp
    } else {
      if (!isDir(src)) throw new Stop('audit wporg: give a plugin folder or its release zip')
      dir = src
    }
    // A zip holds one plugin folder (Finder adds __MACOSX): the plugin root is that folder, and its name is the slug.
    const rootPhp = d => entriesOf(d).filter(e => e.isFile() && e.name.endsWith('.php')).map(e => e.name).sort(byBytes)
    const hasHeader = d => rootPhp(d).some(f => (read(join(d, f)) ?? '').includes('Plugin Name:'))
    if (!isFile(join(dir, 'readme.txt')) && !hasHeader(dir)) {
      const subs = entriesOf(dir).filter(e => e.isDirectory() && !e.name.startsWith('.') && e.name !== '__MACOSX')
      if (subs.length === 1 && subs[0] !== undefined) dir = join(dir, subs[0].name)
    }
    const folderSlug = tmp !== undefined && dir !== tmp ? folderSlugOf(dir) : ''
    // A plugin folder's own .git is not shipped; a .git inside a zip is, and is reported.
    const skipGit = tmp === undefined
    const main = rootPhp(dir).find(f => (read(join(dir, f)) ?? '').includes('Plugin Name:'))
    const left = []
    const files = walk(dir, n => /\.(php|js)$/.test(n), skipNames, left).sort(byBytes)
    const texts = new Map(files.map(f => [f, read(join(dir, f)) ?? '']))
    const uploadsAny = [...texts.values()].some(t => t.includes('wp_upload_dir'))
    // The External services section, lowercased: hosts must be named there, not anywhere in the readme.
    const readmeText = isFile(join(dir, 'readme.txt')) ? read(join(dir, 'readme.txt')) ?? '' : undefined
    let external = ''
    if (readmeText !== undefined) {
      const section = []
      let on = false
      for (const l of readmeText.split('\n')) {
        if (/^== *[Ee]xternal [Ss]ervices *==/.test(l)) {
          on = true
          section.push('x')
        } else {
          if (/^== /.test(l)) on = false
          if (on) section.push(l.toLowerCase())
        }
      }
      external = section.join('\n').replace(/\n+$/, '')
    }
    const out = []
    for (const f of files) out.push(...lineFindings(texts.get(f) ?? '', f.endsWith('.php') ? 'php' : 'js', f, uploadsAny))
    // Direct file access: every PHP file stops when loaded outside WordPress. An index.php that only says "Silence is golden" and
    // translation files have nothing to run.
    const open = files.filter(f => f.endsWith('.php') && !`/${f}`.includes('/languages/') && !/ABSPATH|WPINC|WP_UNINSTALL_PLUGIN|Silence is golden/.test(texts.get(f) ?? ''))
    if (open.length > 0) out.push(`${open.length} PHP file(s) without a direct-access guard (defined( 'ABSPATH' ) || exit;): ${open.slice(0, 5).map(f => `${f} `).join('')}`)
    out.push(...meta(dir, main, folderSlug))
    // G6 and G7: every outside host in code is named in == External services == (what, which data, when, terms, privacy). Translation
    // files are reported below as a whole; their strings are not scanned for hosts.
    for (const f of files.filter(x => !`/${x}`.includes('/languages/'))) {
      for (const [host, where] of hostsOf(texts.get(f) ?? '', f)) {
        const dom = host.split('.').slice(-2).join('.')
        if (external === '') out.push(`${where}: links or calls ${host}, and readme.txt has no == External services == section (what the service is, what data is sent and when, terms and privacy links)`)
        else if (!external.includes(dom)) out.push(`${where}: ${host} is not named in readme.txt == External services == (add it with its terms and privacy links, or remove the link)`)
      }
    }
    // Package contents: dev folders and files, and bundled translations (translate.wordpress.org serves those).
    const dev = []
    crawl(dir, (rel, e) => {
      if (skipGit && rel === '.git') return false
      if (!DEV_NAME.test(e.name)) return true
      dev.push(rel)
      return false
    })
    out.push(...dev.sort(byBytes).map(p => `${p}: dev or hidden file in the package: leave it out of the wp.org zip (composer.json and package.json may stay)`))
    const translations = []
    crawl(dir, (rel, e) => {
      if (skipGit && rel === '.git') return false
      if (e.isFile() && (/\.(po|mo)$/.test(e.name) || e.name.endsWith('.l10n.php') || (/\/languages\/.*_[A-Z][A-Z].*\.(php|json)$/.test(`/${rel}`)))) translations.push(rel)
      return true
    })
    out.push(...translations.sort(byBytes).map(p => `${p}: translation file in the package: drop it from the wp.org build (translate.wordpress.org serves translations; .pot may stay)`))
    if (tmp !== undefined && statSync(src).size > 10485760) out.push(`${src.replace(/.*[\\/]/, '')}: over 10 MB; the directory takes 10 MB at most`)
    const phars = []
    crawl(dir, (rel, e) => {
      if (skipGit && rel === '.git') return false
      if (e.name.endsWith('.phar')) phars.push(rel)
      return true
    })
    out.push(...phars.map(p => `${p}: .phar archive in the package: ship readable source`))
    const blocks = []
    const libs = []
    crawl(dir, (rel, e) => {
      if (skipGit && rel === '.git') return false
      if (e.name === 'node_modules') return false
      if (e.name === 'block.json') blocks.push(rel)
      if (e.isFile() && LIB_NAMES.test(e.name)) libs.push(rel)
      return true
    })
    for (const f of blocks) {
      if (/"name"[ \t\r\n]*:[ \t\r\n]*"(core|wordpress)\//.test(read(join(dir, f)) ?? '')) out.push(`${f}: block name uses the reserved core/ or wordpress/ namespace`)
    }
    // G13: copies of libraries WordPress already ships.
    out.push(...libs.sort(byBytes).map(p => `${p}: G13: WordPress ships this library: enqueue or use the core copy instead of bundling it`))
    // Bundled Composer libraries: list them with versions, flag core duplicates and non-GPL licenses (a package with no license too).
    const installed = read(join(dir, 'vendor', 'composer', 'installed.json'))
    if (installed !== undefined) {
      const list = composerLibs(installed)
      if (list.length > 0) out.push(`vendor: bundled ${list.map(([n, v]) => `${n} ${v}`).join(', ')}. Each must be the latest stable release (composer outdated --direct)`)
      for (const [n, , lic] of list) {
        if (!GPL_OK.test(lic) || /proprietary/.test(lic)) out.push(`vendor/${n}: G1: license ${lic === '' ? '(none declared)' : lic} is not GPL-compatible`)
      }
      for (const [n] of list) if (CORE_LIBS.test(n)) out.push(`vendor/${n}: G13: WordPress ships this library: use the core copy`)
    }
    // Composer only on the project's own folder, never on an unpacked zip, and never with plugins: a zip's composer.json could run code.
    if (tmp === undefined && isFile(join(dir, 'composer.lock'))) out.push(...outdated(dir))
    if (out.length > 0) console.log(out.join('\n'))
    console.log(`WPORG AUDIT: ${out.filter(l => l !== '').length} finding(s) in ${files.length} file(s). Heuristic: run it on the release zip, read each line. Rules and fixes: skills/lean-gate/WORDPRESS.md, WordPress.org review.`)
    if (left.length > 0) console.log(notChecked(left))
  } finally {
    finish()
  }
}

export async function runWporg(args) {
  try {
    audit(args[0] ?? '.')
  } catch (error) {
    if (!(error instanceof Stop)) throw error
    console.error(`lean-gate: ${error.message}`)
    process.exitCode = 1
  }
}
