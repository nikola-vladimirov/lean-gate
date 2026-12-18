# WordPress, WooCommerce, Bricks and block editor work

The wp-* skills are on demand. Before plugin work, run `lean-gate pack status`; if they are off, `lean-gate pack on wp` and start a new session to load them.

Read this before changing code in a WordPress plugin, theme, WooCommerce extension, Bricks element or block. It applies to companion plugins and scripts too. Routing: the session hook points here for any WordPress project; the audit at release is `lean-gate audit security` on the `lean-gate review-scope` list, plus `lean-gate audit wporg` on the release zip for a WordPress.org plugin (section 7).

Contents table below: open only the section you need.

<!-- toc -->
- 24-32: Contents
- 33-46: 1. Read the docs in the right order
- 47-58: 2. Check changelogs and version compatibility
- 59-92: 3. Best practices
- 93-116: 4. Security checklist
- 117-141: 5. Fixes
- 142-151: 6. Before calling it done
- 152-184: 7. WordPress.org review
- 185-201: WordPress, Page Builder, and Ecosystem Extensions
  - 189-193: 1. Git-Predictive Dependency Mapping (`lean-gate map predict`)
  - 194-198: 2. Phase-Gate Defensive Shield (`lean-gate check gate`)
  - 199-201: 3. Context Waste Hound (`lean-gate audit waste`)
<!-- /toc -->

## Contents

- 1. Read the docs in the right order
- 2. Check changelogs and version compatibility
- 3. Best practices
- 4. Security checklist
- 5. Fixes (the unsafe pattern and its replacement)
- 6. Before calling it done

## 1. Read the docs in the right order

Verify before you write. Never code from memory for a version you have not checked.

1. **The installed code is the truth.** Read the version in the site, not the newest docs: `wp-includes/version.php` (`$wp_version`), `WC()->version` or the WooCommerce plugin header, the Bricks version in its plugin header, the block's `block.json`. Read only the function or hook you need, not the whole file.
2. **Official references, in this order:**
   - WordPress functions and hooks: developer.wordpress.org (Function Reference, Hook Reference). Check the "Since" version on each function.
   - WordPress how-to: the Plugin Handbook, the Theme Handbook, the Block Editor Handbook (developer.wordpress.org/block-editor).
   - WooCommerce: developer.woocommerce.com (developer docs, Hooks, Extension guides). For HPOS, the "High-Performance Order Storage" guide.
   - Bricks: bricksbuilder.io documentation, and the Bricks source in the theme or plugin folder for element classes and filters.
   - ACF, when used: the ACF docs for the field types and the `acf/` hooks.
3. **Record what you verified** in the plan or the card note with the URL or file and line, so the next session does not repeat the search. Unofficial blog posts and AI answers are leads until checked against one of the sources above.
4. **Undocumented means unstable.** A hook or class that is not in the reference or the source of the installed version may change without notice. Prefer the documented route, or note the risk in the plan.

## 2. Check changelogs and version compatibility

- **WordPress plugin or theme:** `readme.txt` holds `Requires at least`, `Tested up to`, `Requires PHP` and the `== Changelog ==` section. Read the entries since the version the project targets. A `Tested up to` below the installed WordPress version is a compatibility risk to note.
- **WordPress core:** the release post and the Developer Notes for the version you are targeting (developer.wordpress.org/reference/since). Deprecations show up there first.
- **WooCommerce:** the release notes and the "Developer Notes" or "Upgrade Notice" for each version between the project's target and the installed one. Look especially for deprecated functions (`_deprecated_function` notices), changed hook arguments, HPOS and Store API changes, and blocks checkout changes.
- **Bricks:** the changelog on bricksbuilder.io and the version notes for element and dynamic-data changes. Check the element's own schema before you rely on a setting name; names change between versions.
- **Block editor:** `apiVersion` in `block.json` and the Gutenberg/WordPress version that introduced each block support you use.
- **WordPress 7.2 (the last major release of 2026):** it ships jQuery Migrate 3.6.0 ahead of jQuery 4 (planned for 7.3), so run admin and front-end scripts with `SCRIPT_DEBUG` on and fix every Migrate deprecation notice now (https://make.wordpress.org/core/2026/11/17/preparing-for-jquery-4-with-wordpress-7-2/, 2026-11-17). REST revision and autosave responses now carry only revisioned meta keys (register keys with `revisions_enabled` or the `wp_post_revision_meta_keys` filter), and the comments endpoint's `status` parameter is an array, not a string (https://make.wordpress.org/core/2026/11/17/rest-api-changes-in-wordpress-7-2/, 2026-11-17). The Secrets API (`wp_set_secret()`, `wp_get_secret()`) was announced for 7.2 and then pulled before release: do not code against it until a release ships it (https://make.wordpress.org/core/2026/11/11/the-secrets-api-in-wordpress-7-2/, note of 2026-11-17).
- **PHP 8.6** (released 2026-11-19, supported by WordPress 7.2, minimum PHP still 7.4): code that checks for the `font/sfnt` MIME type must also accept `font/ttf`, and a custom stream wrapper must implement `stream_flush()` or writes through it fail (https://make.wordpress.org/core/2026/11/23/wordpress-and-php-8-6/, 2026-11-23).
- **Tools:** use WPCS 3.4.1 or later (3.4.1 fixed command execution when the `WordPress` or `WordPress-Extra` ruleset scans untrusted code, for example a pull request in CI), Plugin Check 2.2.0 or later and phpstan-wordpress 2.0.5 or later (https://github.com/WordPress/WordPress-Coding-Standards/releases, https://github.com/WordPress/plugin-check/releases, https://github.com/szepeviktor/phpstan-wordpress/releases).
- **Write the result down:** a one-line compatibility note in the plan (minimum WordPress, PHP, WooCommerce, Bricks) with the version you checked it against.

## 3. Best practices

**Structure and lifecycle**
- Prefix every global function, class, option, meta key, hook and CSS class with the project prefix. Use a namespace for classes.
- Hook into `init`, `plugins_loaded` or the specific hook. Do no work at file load. Use `register_activation_hook` and `register_deactivation_hook`, and an `uninstall.php` for cleanup.
- Use the Settings API for options. Pass `false` as the autoload argument for large or rarely read options (`update_option( $name, $value, false )`).
- Check dependencies before using them: `class_exists( 'WooCommerce' )`, `function_exists( 'acf_add_local_field_group' )`, or a hook on `plugins_loaded` to bail out if a required plugin is missing.

**Internationalization**
- Text domain = plugin slug, loaded with `load_plugin_textdomain` or the header. Wrap every user-visible string in `__()`, `_e()`, `esc_html__()` or `sprintf` with `_n()` for plurals.

**Assets**
- Enqueue with `wp_enqueue_script` and `wp_enqueue_style`, with a version number. Never print `<script>` tags directly. Load only where needed.

**WooCommerce**
- Read and write orders through the CRUD API (`wc_get_order`, `wc_get_orders`, `$order->get_meta()`, `$order->update_meta_data()`, `$order->save()`), never `get_post_meta` on an order, because HPOS stores orders outside `posts`.
- Declare HPOS compatibility: `\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'custom_order_tables', __FILE__, true )` on `before_woocommerce_init`.
- Use Action Scheduler for background jobs, not raw cron.
- Never log card numbers, tokens or full payment payloads. Never copy checkout fields such as an account password into order data or meta (https://developer.woocommerce.com/2026/11/11/stripe-gateway-security-update/, 2026-11-11).
- A payment gateway checks on the server that the amount charged equals the order total before it marks the order paid, on every path: cards, express wallets (Apple Pay, Google Pay) and any other method. Square for WooCommerce shipped two fixes where shoppers paid less than the total or nothing (https://developer.woocommerce.com/2026/12/02/security-fix-square/, 2026-12-02).
- From WooCommerce 11.4, cart and checkout blocks load lazily: `woocommerce_blocks_{block_name}_block_registration` fires when the block first renders, not on `init`, and may not fire at all on a request that never renders the block. Do not rely on it for setup that other code needs (https://developer.woocommerce.com/2026/12/03/block-integration-hook-timing-11-4/, 2026-12-03).

**Bricks**
- Element classes extend `\Bricks\Element` and declare the `name`, `category`, `icon` and `controls`. Escape everything the element renders. Treat any custom-code or HTML control as untrusted input.
- Use the dynamic-data and query APIs documented for the installed version; do not read Bricks' internal tables directly.

**Block editor**
- Register blocks from `block.json` with `register_block_type( __DIR__ . '/build' )`. Set `apiVersion` to the current value documented in the Block Editor Handbook, at least 3: from WordPress 7.0 the editor runs in an iframe and Plugin Check flags blocks below 3 (https://github.com/WordPress/plugin-check/releases, 1.9.0, 2026-03-15).
- Build with `@wordpress/scripts`. Use `useBlockProps()` and `RichText` rather than raw markup. For dynamic blocks, escape in `render_callback`.

**Performance**
- Avoid unbounded queries: set `posts_per_page`, use `fields => 'ids'` when only IDs are needed, and set `no_found_rows` when pagination is not used.
- Cache expensive remote data with transients or the object cache, with an expiry.

## 4. Security checklist

Run through this for every change. At release, `lean-gate audit security` on the `review-scope` list flags most of the items below as a starting point; reading the code is still required.

- **Input:** every value from `$_GET`, `$_POST`, `$_REQUEST`, `$_COOKIE`, `$_FILES`, `$_SERVER`, REST params and AJAX data is untrusted. Sanitize on the way in (`sanitize_text_field`, `absint`, `sanitize_key`, `wp_unslash` first for superglobals).
- **Output:** escape on the way out for the context: `esc_html`, `esc_attr`, `esc_url`, `esc_js`, `wp_kses_post` for trusted HTML, `esc_textarea`.
- **Authorization:** every state-changing handler checks a capability (`current_user_can( 'manage_woocommerce' )` and the like), not only "is logged in". Admin screens check the capability before rendering.
- **CSRF:** every form and AJAX action verifies a nonce (`wp_nonce_field` plus `check_admin_referer`, or `check_ajax_referer`). A nonce proves intent, not permission, so keep the capability check too.
- **REST:** every route has a real `permission_callback`. `__return_true` is only acceptable for public read-only data with no sensitive fields.
- **SQL:** build queries with `$wpdb->prepare()` (`%s`, `%d`, `%f`, `%i` for identifiers). Never concatenate request data. Use `$wpdb->esc_like()` for LIKE clauses.
- **Redirects:** use `wp_safe_redirect()` and validate the target against an allowlist.
- **Uploads:** use `wp_handle_upload()` or `wp_handle_sideload()` with an allowed MIME list. Never trust the `$_FILES` type or extension alone. Store outside executable paths or with `.htaccess` rules where needed.
- **Remote requests:** for URLs from users or settings, use `wp_safe_remote_get()` (blocks internal addresses) and validate the scheme.
- **Dangerous functions:** no `eval`, `assert`, `create_function`, `system`, `exec`, `shell_exec`, `passthru` on request or stored data. `unserialize` on untrusted data is a code-execution risk: use `json_decode` or `maybe_unserialize` only on data you wrote and trust, or pass `allowed_classes => false`.
- **Secrets:** API keys and tokens never go to JavaScript or to the page. Store them with `update_option( ..., false )`, never in a file under the web root.
- **Data exposure:** REST and AJAX responses return only the fields the caller may see. Never return password hashes, tokens or other users' data.
- **Dependencies:** run `composer audit` and `npm audit` where the project uses them. Check the WordPress plugin security advisories for the plugins and versions the project depends on.
- **JavaScript:** use `textContent` or `createElement`, not `innerHTML`, for data. Pass server data with `wp_localize_script` or `data-` attributes, escaped.
- **Roles:** never take a user's role from request data, a form field or a shortcode attribute. Set it on the server from a fixed list, and check that the current user may edit the page or form that registers users. Meta Box CVE-2026-13355 let anyone turn a page into a form that created administrators (https://patchstack.com/articles/exploitation-attempts-observed-against-meta-box-aio-privilege-escalation-cve-2026-13355/, 2026-12-17).
- **Remote content written to disk:** a public endpoint (a `wp_ajax_nopriv_` action or an open REST route) that takes a URL must accept only your own host, and content fetched from a URL is never saved under a file name or extension taken from the input. WP Rocket CVE-2026-125812 downloaded attacker content and saved it as PHP (https://patchstack.com/articles/critical-wp-rocket-rce-cve-2026-125812-under-active-attack/, 2026-11-27).
- **Query arrays:** never pass request data straight into `meta_query` or `tax_query`. Build the array yourself and take keys, `compare` and `relation` values from a fixed list. WordPress 7.1.5 fixed SQL injection through nested `relation` values in `WP_Meta_Query` when a caller passed request data in, and an XSS when untrusted input was the store namespace of `wp_interactivity_data_wp_context()` (https://patchstack.com/articles/wordpress-7-1-5-security-release/, 2026-11-18).
- **Remote feeds and HTML allowlists:** do not render a vendor notice or news feed as HTML in wp-admin; show it as text or drop it. A custom `wp_kses()` allowlist never allows `script`, `style`, `iframe` or `on*` attributes. A compromised Popup Maker notice feed ran a script in administrators' browsers because its allowlist let `<script>` through (https://www.wordfence.com/blog/2026/12/popup-maker-supply-chain-compromise/, 2026-12-13).
- **Abilities API (WordPress 7.0+):** every ability declares `required_capabilities` for checks that apply to every call (WordPress 7.2), or a `permission_callback` that checks the input too; input is sanitized against the ability's schema (https://make.wordpress.org/core/2026/11/19/abilities-api-updates-in-wordpress-7-2/, 2026-11-19).

## 5. Fixes

Each row is an unsafe pattern and the replacement. Apply the fix at the source, not just on the line the audit reports.

| Unsafe | Fix |
| --- | --- |
| `echo $_GET['x'];` | `echo esc_html( sanitize_text_field( wp_unslash( $_GET['x'] ) ) );` |
| `$wpdb->query( "DELETE FROM t WHERE id = $id" )` | `$wpdb->query( $wpdb->prepare( 'DELETE FROM t WHERE id = %d', absint( $id ) ) );` |
| `add_action( 'wp_ajax_save', 'save' );` with no checks | In `save()`: `check_ajax_referer( 'save_action', 'nonce' );` then `if ( ! current_user_can( 'edit_posts' ) ) { wp_send_json_error( null, 403 ); }` |
| `register_rest_route( ..., [ 'permission_callback' => '__return_true' ] )` on a write route | `'permission_callback' => fn () => current_user_can( 'manage_options' )` |
| `update_option( 'k', $_POST['k'] );` | `update_option( 'k', sanitize_text_field( wp_unslash( $_POST['k'] ) ), false );` |
| `wp_redirect( $_GET['next'] );` | `wp_safe_redirect( $url );` with `$url` checked against an allowlist |
| `eval( $_POST['code'] );` | Remove. Use a fixed set of allowed actions. |
| `unserialize( $_COOKIE['d'] );` | `json_decode( wp_unslash( $_COOKIE['d'] ), true );` with a schema check |
| `include $_GET['page'] . '.php';` | Map the value to a fixed file from an allowlist. |
| `$file = $_FILES['f']; move_uploaded_file( ... );` | `wp_handle_upload( $_FILES['f'], [ 'test_form' => false, 'mimes' => $allowed ] );` |
| `wp_remote_get( $_POST['url'] );` | `wp_safe_remote_get( esc_url_raw( $url ) );` |
| `el.innerHTML = data;` | `el.textContent = data;` |
| `echo '<script>var k = "' . $key . '";</script>';` | `wp_localize_script( 'handle', 'myData', [ 'key' => $key ] );` |
| `$order = get_post_meta( $order_id, 'x', true );` | `$order = wc_get_order( $order_id ); $order->get_meta( 'x' );` |
| `wp_insert_user( [ ..., 'role' => $_POST['role'] ] );` | `'role' => get_option( 'default_role' )`, or a value checked against a fixed list of low roles |
| `wp_kses( $html, [ 'script' => [ 'src' => true ] ] );` | `wp_kses_post( $html );`, or an allowlist without `script`, `style`, `iframe` and `on*` attributes |

After each fix, re-run `lean-gate audit security` on the affected files and confirm the line no longer appears, then read the surrounding code once more. The tool is a heuristic: it finds lines to check, and a clean run does not prove the code is safe.

## 6. Before calling it done

- The plan or card records the versions checked and the docs used (section 1), with URLs or file references.
- The changelog check (section 2) is written down: minimum WordPress, PHP, WooCommerce and Bricks versions.
- At release: `lean-gate audit security` has been run on the `review-scope` list, and every finding was either fixed or explained.
- For WordPress or WooCommerce performance or HPOS risk, `lean-gate audit perf` has been run on the same list; CRITICAL hits are fixed or explained before the card is `done`. Deeper audits go to the `wp-woo-performance-audit` skill.
- `php -l` and `lean-gate check gate <card>` pass for the changed PHP files.
- For Bricks, WooCommerce checkout or block changes, the change has been tested in the real builder or site, not only in a mock (see the project's own testing rules).
- For a plugin that goes to WordPress.org: `lean-gate audit wporg <release zip>` has been run and every finding fixed or explained (section 7).

## 7. WordPress.org review

The plugin review team rejects or closes plugins for the 18 detailed guidelines and a list of common issues. Every rule, distilled from all 102 Plugin Handbook pages with their sources, is in `reference/wp-plugin-handbook.md` (read its contents table, then one section). Writing code for a WordPress.org plugin, follow its Security, Common issues and readme.txt sections from the first line, not only at release.

Before every zip, tag or SVN commit of a WordPress.org plugin, run `lean-gate audit wporg` on the release zip (or the plugin folder) and fix what it finds. The `wporg-audit-before-release` gate rule warns (or blocks, at block) on a zip, tag, GitHub release or `svn commit` of a plugin whose `readme.txt` has a `Stable tag:` when the audit has not run in the session, and on an SVN commit message that says nothing ("update", "cleanup").

Run Plugin Check 2.2.0 or later as well: it checks what `audit wporg` does not, among them React 19 incompatibilities, raster images used as admin menu icons (use an SVG or a Dashicon), code that reads AI Connector API keys directly, and `Tested up to`, which it now reads only from `readme.txt`. A `.pcpignore` file excludes paths on request (https://github.com/WordPress/plugin-check/releases, 2.2.0, 2026-11-06).

| Guideline | `audit wporg` flags | Check by hand |
| --- | --- | --- |
| Intro | | Contact email on WordPress.org is current, no auto-reply; security fixes ship fast |
| G1 GPL | No or non-GPL `License:` in the main file or readme; bundled Composer libraries with a non-GPL license | Fonts, images and copied snippets are GPL-compatible |
| G2 Responsible | (all checks) | Third-party API terms allow the use; code a reviewer asked to remove stays removed |
| G3 Stable version | `Stable tag: trunk` | The directory copy is never behind other channels |
| G4 Readable code | `eval(base64_decode`, packed or hex-escaped code; minified JS with no source in the zip and no source link in the readme | Names mean something |
| G5 No trialware | Calls like `is_pro()`, `license_is_valid()`, `trial_days()` | Nothing locked, nothing expires; premium code lives in an add-on |
| G6 SaaS | Every outside host in code must be named in `== External services ==` | The service does real work, not only licence checks |
| G7 No tracking | Telemetry and analytics code; hosts missing from `== External services ==` | Every outside call is opt-in or part of a documented service |
| G8 No remote code | Update checkers, upgraders, CDN scripts and styles (fonts excepted), admin iframes | Nothing installs or updates from outside wp.org |
| G9 Honest | Crypto mining; "GDPR compliant", "guarantees compliance" in the readme | No fake reviews, no traffic promises |
| G10 No credits | `Powered by` in code | Any front-end credit is opt-in, off by default |
| G11 Dashboard | `admin_notices` with no dismissal or screen check; `remove_all_actions( 'admin_notices' )` | Upsells only on the plugin's own screens, sparingly |
| G12 Readme spam | More than 5 tags, repeated tags, affiliate or short links | No competitor names as tags; written for people |
| G13 Core libraries | Bundled jQuery, jQuery UI, React, Lodash, Underscore, Backbone, Moment, Masonry, PHPMailer, SimplePie, phpass, PclZip, getID3, Requests, sodium_compat | |
| G14 SVN | Vague SVN commit messages (gate rule) | Commit to SVN only finished releases, not every change |
| G15 Versions | `Stable tag` differs from `Version:`; version constant differs; no changelog entry for the version | Every release raises the version |
| G16 Complete | "lorem ipsum", "coming soon" in the readme | The zip works as submitted; no name reserving |
| G17 Trademarks | Slug or name starting with a brand (WooCommerce, Woo, Google, Temu, PayPal...), `wordpress` anywhere in the slug, `plugin` in the slug, Text Domain not the slug | Brand names only after "for", "with" or "using" |
| G18 Directory rights | | Reviewers can change the rules or close a plugin: answer review emails in full |
| Common issues | Inline `<script>`/`<style>`, unsanitized nonces, whole `$_POST` arrays, `json_decode` on request data, file writes outside uploads, code editors and CSS compilers, HEREDOC, short tags, unescaped `_e()`, variable gettext, raw cURL, global PHP settings (`set_time_limit`, `ini_set`), reserved `wp_` prefixes, changing other plugins, `register_setting` with no sanitizer, missing `ABSPATH` guards, dev and hidden files, bundled translations, `.phar`, `core/` block names, readme over 10 KB or missing fields, zip over 10 MB, outdated Composer libraries | Prefix everything with the slug; escape late, sanitize early |

The scan is a heuristic: it finds lines to read, and a clean run does not mean the review will pass.

## WordPress, Page Builder, and Ecosystem Extensions

For WordPress, WooCommerce, Bricks Builder, or Block Editor code, three operations apply. None needs setup: `map predict` and `audit waste` run on demand, and the gate runs when a card moves to `done` (`LEAN_GATE_SKIP=1` turns it off for one command):

### 1. Git-Predictive Dependency Mapping (`lean-gate map predict`)
* Before prompting the user or splitting a phase into tasks, the engine executes a Git history analysis.
* It scans the last 10 local commits to check which files historically change together (e.g., a Bricks query element causing structural adjustments inside `class-woocommerce-companion.php`).
* It automatically reads the file maps of *both* associated files in a single pass, preventing broken hooks or silent template failures.

### 2. Phase-Gate Defensive Shield (`lean-gate check gate`)
* When a subagent updates a card to `done` on the append-only `BOARD.md`, the engine intercepts the task closure before it reaches the lead context.
* It executes localized terminal validation checks (`php -l` and `wpcs` rulesets).
* If a syntax or escaping check fails, the tool rolls the card status back to `todo`, writes the raw validation error output directly to the card note, and forces the subagent to repair the bug locally.

### 3. Context Waste Hound (`lean-gate audit waste`)
* Scans files for token-wasting code clutter (such as massive boilerplate comments, redundant hook declarations, or dangling `error_log()` entries).
* Dry run by default. With `--apply` (git repositories only), comment blocks move verbatim into `docs/ARCHIVE.md` and leave a one-line pointer, which lowers the baseline token overhead per session. Debug logs and repeated hooks are reported, never removed.
