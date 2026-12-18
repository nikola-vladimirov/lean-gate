import { expect, test } from 'claude-code/testing'

import { extOf, outline } from './outline'

const lines = (...parts: string[]): string => `${parts.join('\n')}\n`

// Every expectation below is what the bash version (map_file, awk) printed for the same file, 2026-12-18.

test('P8 map: PHP classes, methods and functions are nested by indent, with the range each one covers', () => {
  const php = lines('<?php', 'abstract class Foo extends Bar {', '    public function bar() {', '    }', '    private static function baz(): int {', '    }', '}', 'function top() {', '}', 'interface I {}', 'trait T {', '    function &ref() {}', '}', 'enum E {}')
  expect(outline(php, 'php')).toEqual([
    '     2-7      abstract class Foo extends Bar',
    '     3-4        public function bar()',
    '     5-7        private static function baz(): int',
    '     8-9      function top()',
    '    10-10     interface I {}',
    '    11-13     trait T',
    '    12-13       function &ref() {}',
    '    14-14     enum E {}',
  ])
})

test('P8 map: TypeScript and JavaScript take classes, functions, arrow constants and indented methods, not control flow', () => {
  const ts = lines('import x from "y"', 'export default class App {', '  render() {', '    if (x) {', '    }', '  }', '  static async load(a, b): Promise<void> {', '  }', '}', 'export async function main() {}', 'export const f = async (a, b) => {', '}', 'const g = x => x', 'let h = function () {}', 'function* gen() {}', 'interface Props {', '}', 'export abstract class Base {}')
  expect(outline(ts, 'ts')).toEqual([
    '     2-9      export default class App',
    '     3-6        render()',
    '     7-9        static async load(a, b): Promise<void>',
    '    10-10     export async function main() {}',
    '    11-12     export const f = async (a, b) =>',
    '    13-13     const g = x => x',
    '    14-14     let h = function () {}',
    '    15-15     function* gen() {}',
    '    16-17     interface Props',
    '    18-18     export abstract class Base {}',
  ])
})

test('P8 map: markdown headings nest by #, a fenced ## is not one, and CRLF text is read as LF', () => {
  const md = lines('# Title', 'text', '## Sec A', '```', '## not a heading', '```', '### Sub', '## Sec B', '#hashtag no space', '# Top two')
  expect(outline(md, 'md')).toEqual(['     1-9      # Title', '     3-7        ## Sec A', '     7-7          ### Sub', '     8-9        ## Sec B', '    10-10     # Top two'])
  expect(outline('# CR heading\r\n## second\r\ntext\r\n', 'markdown')).toEqual(['     1-3      # CR heading', '     2-3        ## second'])
  // a last line with no newline still counts, and ends the range
  expect(outline('no newline at end\n## H\nlast', 'md')).toEqual(['     2-3      ## H'])
})

test('P8 map: Python, Go, Ruby, Rust, Java and shell each have their own openers', () => {
  expect(outline(lines('def top():', '    pass', 'class K:', '    def m(self):', '        pass', '    async def am(self):', '        pass'), 'py')).toEqual(['     1-2      def top():', '     3-7      class K:', '     4-5        def m(self):', '     6-7        async def am(self):'])
  expect(outline(lines('package main', 'func main() {', '}', 'type S struct {', '}', 'type I interface {', '}', 'type A = int'), 'go')).toEqual(['     2-3      func main()', '     4-5      type S struct', '     6-8      type I interface'])
  expect(outline(lines('module M', '  class C', '    def m', '    end', '  end', 'end'), 'rb')).toEqual(['     1-6      module M', '     2-6        class C', '     3-6          def m'])
  expect(outline(lines('pub struct S;', 'impl S {', '    pub fn new() -> Self { S }', '    pub(crate) async fn go() {}', '}', 'mod m {', '}'), 'rs')).toEqual(['     1-1      pub struct S;', '     2-5      impl S', '     3-3        pub fn new() -> Self { S }', '     4-5        pub(crate) async fn go() {}', '     6-7      mod m'])
  expect(outline(lines('public class A {', '    public void m() {', '    }', '    private int x;', '    public static void main(String[] a) {', '    }', '    public int f(int a);', '}', 'interface I {}'), 'java')).toEqual(['     1-8      public class A', '     2-4        public void m()', '     5-8        public static void main(String[] a)', '     9-9      interface I {}'])
  expect(outline(lines('#!/usr/bin/env bash', 'a() {', '}', 'function b {', '}', 'c () { :; }', '  nested() {', '  }'), 'sh')).toEqual(['     2-5      a()', '     6-8      c () { :; }', '     7-8        nested()'])
})

test('P8 map: an unknown kind says so, an empty file or a file with no symbols says that', () => {
  expect(outline('x\ny\n', 'csv')).toEqual(['(no outline for .csv files: use grep -n to find the lines, then read a range)'])
  expect(outline('', 'csv')).toEqual(['(no headings or symbols found)'])
  expect(outline('', 'ts')).toEqual(['(no headings or symbols found)'])
  expect(outline('x\n', 'MD')).toEqual(['(no outline for .MD files: use grep -n to find the lines, then read a range)'])
})

test('P8 map: a signature is cut at 110 bytes and never inside a character', () => {
  expect(outline(`# ${'x'.repeat(130)}\n`, 'md')).toEqual([`     1-1      # ${'x'.repeat(108)}`])
  // "# héllo " is 9 bytes, so 101 are left for 2-byte letters: 50 fit, and the half of the 51st is dropped (awk kept it)
  expect(outline(`# héllo ${'é'.repeat(70)}\n`, 'md')).toEqual([`     1-1      # héllo ${'é'.repeat(50)}`])
})

test('P8 map: the kind comes from the last dot of the name, lower case, else from the #! line', () => {
  expect(extOf('Main.TS', '')).toBe('ts')
  expect(extOf('a.b.PHP', '')).toBe('php')
  expect(extOf('.bashrc', '')).toBe('bashrc')
  expect(extOf('x.', '')).toBe('')
  expect(extOf('run', '#!/usr/bin/env python3')).toBe('py')
  expect(extOf('run', '#!/usr/bin/env node')).toBe('js')
  expect(extOf('run', '#!/usr/bin/env ruby')).toBe('rb')
  expect(extOf('run', '#!/usr/bin/php')).toBe('php')
  expect(extOf('run', '#!/bin/bash')).toBe('sh')
  expect(extOf('run', '#!/usr/bin/env zsh')).toBe('sh')
  expect(extOf('run', 'echo hi')).toBe('none')
  expect(extOf('run', '#!')).toBe('none')
  // the first word that matches wins, in the order python, node, ruby, php, sh
  expect(extOf('run', '#!/usr/bin/env python node')).toBe('py')
})

test('P8 map: a minified one-line bundle still gives its one symbol, as it did before', () => {
  const bundle = `var c=(r,t=0,e=1)=>${'r>e?e:r<t?t:r;'.repeat(2000)}`
  expect(outline(bundle, 'js')).toEqual([`     1-1      ${bundle.slice(0, 110)}`])
})
