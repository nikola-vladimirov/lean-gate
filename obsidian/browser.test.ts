import { expect, test } from 'claude-code/testing'

import { fieldRefusal, pressEnter, type Field } from './browser'

const field = (over: Partial<Field>): Field => ({ tag: 'input', type: 'text', autocomplete: '', words: '', masked: 'none', ...over })

// What Enter did to a stand-in field: the events it got, and whether its form was sent and how.
function enter(o: { tag?: string; buttons?: string[]; stop?: string; form?: boolean }): string[] {
  const did: string[] = []
  const elements = (o.buttons ?? []).map(type => ({ type, click: () => did.push(`click ${type}`) }))
  const target = {
    localName: o.tag ?? 'input',
    form: o.form === false ? null : { elements, requestSubmit: () => did.push('send') },
    dispatchEvent: (e: { type: string; key: string }) => {
      did.push(`${e.type} ${e.key}`)
      return e.type !== o.stop
    },
  }
  class Key {
    readonly key: string
    constructor(readonly type: string, init: { key: string }) {
      this.key = init.key
    }
  }
  pressEnter(target as unknown as Element, { KeyboardEvent: Key } as unknown as Window & typeof globalThis)
  return did
}

test('browser: Enter sends a form through its button, or itself, unless the page takes the key', () => {
  const keys = ['keydown Enter', 'keypress Enter']
  expect(enter({ buttons: ['text', 'submit', 'submit'] })).toEqual([...keys, 'click submit', 'keyup Enter'])
  expect(enter({ buttons: ['button'] })).toEqual([...keys, 'send', 'keyup Enter'])
  expect(enter({ buttons: ['submit'], stop: 'keydown' })).toEqual(['keydown Enter', 'keyup Enter'])
  expect(enter({ tag: 'textarea', buttons: ['submit'] })).toEqual([...keys, 'keyup Enter'])
  expect(enter({ form: false })).toEqual([...keys, 'keyup Enter'])
})

test('browser: password, one-time code and payment fields are never typed into', () => {
  const secret = [
    field({ type: 'password' }),
    field({ masked: 'disc' }),
    field({ autocomplete: 'one-time-code' }),
    field({ autocomplete: 'section-a billing cc-number' }),
    field({ autocomplete: 'CURRENT-PASSWORD' }),
    ...['otp', 'card_number', 'cardNumber', 'CVV', 'IBAN', 'Security code', 'PIN code', 'Expiry date', 'Парола', 'Номер на карта'].map(words => field({ words })),
  ]
  for (const f of secret) expect(fieldRefusal(f)).toContain("owner's to type")
})

test('browser: ordinary text fields pass, other controls are clicked instead', () => {
  const plain = ['name', 'shipping address', 'company', 'passenger', 'spinner', 'postal code', 'q'].map(words => field({ words }))
  plain.push(field({ tag: 'textarea', type: '', words: 'comment' }), field({ type: 'search' }), field({ tag: 'div', type: '' }))
  for (const f of plain) expect(fieldRefusal(f)).toBeUndefined()
  for (const type of ['checkbox', 'radio', 'file', 'submit', 'button', 'range', 'color']) expect(fieldRefusal(field({ type }))).toContain('not a text field')
})
