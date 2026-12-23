/* eslint-disable security/detect-object-injection -- security-ok: the day key is made by dayKey(); the agent and session ids are read with hasOwnProperty and written with defineProperty, so a name such as __proto__ is an ordinary key here */
import type { Pool } from './chat-types'

export interface LedgerData {
  days: Record<string, Record<string, number>>
  sessions: Record<string, number>
  firstApiAsked: string[]
}

export const emptyLedger = (): LedgerData => ({ days: {}, sessions: {}, firstApiAsked: [] })

const pad = (n: number): string => String(n).padStart(2, '0')

export const dayKey = (now: Date): string => `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`

const bump = (record: Record<string, number>, key: string, by: number): void => {
  const before = Object.prototype.hasOwnProperty.call(record, key) ? record[key] ?? 0 : 0
  Object.defineProperty(record, key, { value: before + by, writable: true, enumerable: true, configurable: true })
}

export function addCost(d: LedgerData, sessionId: string, agentId: string, pool: Pool, usd: number, now: Date): void {
  if (!Number.isFinite(usd) || usd < 0) return
  const day = dayKey(now)
  const key = `${agentId}|${pool}`
  let bucket = d.days[day]
  if (bucket === undefined) {
    bucket = {}
    d.days[day] = bucket
  }
  bump(bucket, key, usd)
  bump(d.sessions, sessionId, usd)
}

export function todayUsd(d: LedgerData, agentId: string, pool: Pool, now: Date): number {
  const bucket = d.days[dayKey(now)]
  if (bucket === undefined) return 0
  const key = `${agentId}|${pool}`
  return Object.prototype.hasOwnProperty.call(bucket, key) ? bucket[key] ?? 0 : 0
}

// Whether the agent has told a price here, in either pool, in the days that are kept.
export const hasPriced = (d: LedgerData, agentId: string): boolean =>
  Object.values(d.days).some(day => Object.hasOwn(day, `${agentId}|account`) || Object.hasOwn(day, `${agentId}|api`))

export function sessionUsd(d: LedgerData, sessionId: string): number {
  return Object.prototype.hasOwnProperty.call(d.sessions, sessionId) ? d.sessions[sessionId] ?? 0 : 0
}

export function capReached(d: LedgerData, agentId: string, capUsd: number | undefined, now: Date): boolean {
  if (capUsd === undefined || capUsd === 0) return false
  return todayUsd(d, agentId, 'api', now) >= capUsd
}

export function prune(d: LedgerData, now: Date, keepDays: number): void {
  if (!Number.isFinite(keepDays) || keepDays < 1) {
    d.days = {}
    return
  }
  const keep = Math.floor(keepDays)
  const cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (keep - 1))
  const min = dayKey(cutoff)
  for (const day of Object.keys(d.days)) {
    if (day < min) delete d.days[day]
  }
}

export const money = (usd: number): string => {
  if (!Number.isFinite(usd) || usd <= 0) return '$0'
  if (usd < 0.01) return '<$0.01'
  const cents = Math.round(usd * 100)
  return `$${(cents / 100).toFixed(2)}`
}
