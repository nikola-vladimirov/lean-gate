import { expect, test } from 'claude-code/testing'

import { fieldRefusal, type Field } from './browser'

const field = (over: Partial<Field>): Field => ({ tag: 'input', type: 'text', autocomplete: '', words: '', masked: 'none', ...over })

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
