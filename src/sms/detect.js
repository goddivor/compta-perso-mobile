/* Mixx SMS detection: permission, reading the pending SMS and turning one
   into TransactionForm params. Reading goes through the local native module
   (modules/mixx-sms), which only ever queries Mixx senders. Nothing here
   writes to the database: the user saves through the pre-filled form. */
import { PermissionsAndroid, Platform } from 'react-native'
import { MixxSms } from '../../modules/mixx-sms'
import { parseMixxSms } from './mixx'
import { today, isValidDay } from '../utils/format'

export const MIXX_OPERATOR_ID = 'tg-mixx-by-yas'
const READ_LIMIT = 100

export const isAvailable = () => Platform.OS === 'android' && !!MixxSms

export async function hasSmsPermission() {
  if (!isAvailable()) return false
  return PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_SMS)
}

// 'granted' | 'denied' | 'blocked' (never ask again: only the app settings can grant it)
export async function requestSmsPermission() {
  if (!isAvailable()) return 'denied'
  const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_SMS)
  if (r === PermissionsAndroid.RESULTS.GRANTED) return 'granted'
  return r === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN ? 'blocked' : 'denied'
}

// Listener for new SMS while the app is open; returns an unsubscribe function
export function onSmsChange(fn) {
  if (!isAvailable()) return () => {}
  const sub = MixxSms.addListener('onSmsChange', fn)
  return () => sub.remove()
}

// Pending detections, newest first: parsed Mixx SMS received after `since`
// whose reference is neither handled nor in `skip` (opened then left)
export async function readPending(config, skip = new Set()) {
  if (!isAvailable() || !config.enabled || !config.since) return []
  const rows = await MixxSms.readSince(config.since, READ_LIMIT)
  const handled = new Set(config.handled)
  const seen = new Set()
  const out = []
  for (const row of rows) {
    const tx = parseMixxSms(row.address, row.body)
    if (!tx || handled.has(tx.ref) || skip.has(tx.ref) || seen.has(tx.ref)) continue
    seen.add(tx.ref)
    out.push({ ...tx, smsDate: row.date })
  }
  return out.reverse()
}

// The Mixx wallet account: the saved one if it still exists, else the only
// account linked to the Mixx by Yas operator, else null (the user picks it)
export function resolveMixxAccount(config, accounts) {
  if (config.accountId && accounts.some((a) => String(a.id) === String(config.accountId))) return config.accountId
  const mixx = accounts.filter((a) => a.operator_id === MIXX_OPERATOR_ID)
  return mixx.length === 1 ? mixx[0].id : null
}

export const isBankTransfer = (tx) => tx.kind === 'bank_to_mixx' || tx.kind === 'mixx_to_bank'

// Shown label of a bank account number: '…0501' (last 4 digits), or the text as given
export function bankLabel(bank) {
  const s = String(bank || '')
  return /^\d{6,}$/.test(s) ? `…${s.slice(-4)}` : s
}

// Default description of a detection, also its title in the detection sheet
export function describe(tx, t) {
  const name = tx.counterpart
  const key = {
    send: 'mixx.desc.send', receive: 'mixx.desc.receive', withdraw: 'mixx.desc.withdraw',
    deposit: 'mixx.desc.deposit', payment: 'mixx.desc.payment', airtime: 'mixx.desc.airtime',
  }[tx.kind]
  if (!key) return t('mixx.desc.bank')
  return name ? t(key, { name }) : t(`${key}Plain`)
}

/* TransactionForm params for a detection. bankAccountId: the Argo account of
   the bank side of a Pass Mixx transfer, 'none' (record it on Mixx only) or
   undefined (not a bank transfer). */
export function toFormParams(tx, { mixxAccountId, bankAccountId, categories, t }) {
  const withdrawal = categories.find((c) => c.builtin_key === 'withdrawal')
  const date = tx.date && isValidDay(tx.date) && tx.date <= today() ? tx.date : today()
  const prefill = {
    mode: tx.flow === 'CREDIT' ? 'CREDIT' : 'DEBIT',
    account_id: mixxAccountId,
    linked_account_id: '',
    amount: tx.amount,
    fees: tx.flow === 'CREDIT' ? 0 : tx.fees,
    category_id: tx.kind === 'withdraw' || isBankTransfer(tx) ? withdrawal?.id ?? '' : '',
    date,
    description: describe(tx, t),
  }
  if (isBankTransfer(tx)) {
    const incoming = tx.kind === 'bank_to_mixx'
    if (bankAccountId && bankAccountId !== 'none') {
      // A transfer: the fees sit on the debited (source) leg
      prefill.mode = 'TRANSFER'
      prefill.account_id = incoming ? bankAccountId : mixxAccountId
      prefill.linked_account_id = incoming ? mixxAccountId : bankAccountId
      prefill.fees = tx.fees
    } else {
      // Not one of the user's accounts: only the Mixx side is recorded
      prefill.mode = incoming ? 'CREDIT' : 'DEBIT'
      prefill.fees = incoming ? 0 : tx.fees
    }
  }
  return { prefill, smsRef: tx.ref, smsTime: tx.time || null }
}
