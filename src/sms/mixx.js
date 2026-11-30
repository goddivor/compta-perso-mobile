/* Mixx by Yas (Togo) SMS → transaction facts. Pure: no I/O, no app state.
   parseMixxSms(sender, body) returns null for anything that is not a money
   movement on the Mixx wallet (ads, balance checks, errors, data plans or
   airtime received from someone else), otherwise:
     { kind, flow, amount, fees, balance, ref, date, time, counterpart, bank }
   - kind: send | receive | withdraw | deposit | payment | airtime |
           bank_to_mixx | mixx_to_bank
   - flow: DEBIT or CREDIT on the Mixx account, TRANSFER_IN (bank → Mixx) or
     TRANSFER_OUT (Mixx → bank): a transfer becomes two linked rows
   - amount: the base amount (fees excluded), whole units; fees: the fees
     actually paid (refunded fees deducted), 0 when the SMS gives none
   - date 'YYYY-MM-DD' and time 'HH:mm' from the SMS, null when missing
   - ref: Mixx reference, used to never propose the same SMS twice
   Formats change over time (TMoney → Mixx By Yas → Mixx, accents, spacing,
   'Frais: null'): matching is done on a lower-case text without accents, and
   an unrecognised message returns null rather than a guess. */

const AMOUNT = '(\\d{1,3}(?:[ \\u00a0\\u202f]\\d{3})+|\\d+)'
const SENDERS = /mixx/i
// Senders that only carry ads and warnings
const AD_SENDERS = /^(mixx app|alerte mixx)$/i

function plain(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[  ]/g, ' ')
    .replace(/[’`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

function toInt(raw) {
  if (raw == null) return null
  const n = parseInt(String(raw).replace(/[^\d]/g, ''), 10)
  return Number.isFinite(n) ? n : null
}

function amountAfter(text, label) {
  const m = text.match(new RegExp(label + '\\s*:?\\s*' + AMOUNT + '\\s*F', 'i'))
  return m ? toInt(m[1]) : null
}

function parseDate(text) {
  // '29-11-26 08:10', '11/11/25 18:41', or a date alone ('le 03-02-26.')
  const m = text.match(/(\d{2})[-/](\d{2})[-/](\d{2,4})(?:\s+(\d{2}):(\d{2}))?/)
  if (!m) return { date: null, time: null }
  const [, dd, mm, yy, hh, mi] = m
  const year = yy.length === 2 ? `20${yy}` : yy
  if (+mm < 1 || +mm > 12 || +dd < 1 || +dd > 31) return { date: null, time: null }
  return { date: `${year}-${mm}-${dd}`, time: hh ? `${hh}:${mi}` : null }
}

function parseFees(text) {
  // 'Frais: 220 FCFA', 'Frais: null FCFA', minus 'Frais rembourses: 30 FCFA'
  // or 'Frais: 50 FCFA (30 FCFA rembourses)'
  const fees = amountAfter(text, 'frais') || 0
  const refunded =
    amountAfter(text, 'frais rembourses') ??
    toInt((text.match(new RegExp('\\(' + AMOUNT + ' fcfa rembourses\\)', 'i')) || [])[1])
  return Math.max(0, fees - (refunded || 0))
}

function parseBalance(text) {
  const m = text.match(new RegExp('solde(?: mixx(?: by yas)?)?\\s*:\\s*' + AMOUNT, 'i'))
  return m ? toInt(m[1]) : null
}

// 'l'agent 2000001(NAME)' or 'l'agent NAME(2000001)': the name is the part
// that is not the agent code
function agent(text, word) {
  const m = text.match(new RegExp(word + " l'agent ([^(,]*?) ?\\(([^)]+)\\)", 'i'))
  if (!m) return null
  return /^\d*$/.test(m[1].trim()) ? m[2] : m[1]
}

function clean(name) {
  const s = String(name || '').replace(/\s+/g, ' ').trim()
  return s || null
}

// [kind, flow, pattern on the plain lower-case text, counterpart extractor]
const RULES = [
  ['mixx_to_bank', 'TRANSFER_OUT', /vous avez transfere \d[\d ]* fcfa vers le compte/,
    (t) => ({ bank: clean((t.match(/vers le compte ([^,]+),/i) || [])[1]) })],
  ['bank_to_mixx', 'TRANSFER_IN', /vous avez transfere \d[\d ]* fcfa, du compte/,
    (t) => ({ bank: clean((t.match(/du compte (.+?) vers le/i) || [])[1]) })],
  ['send', 'DEBIT', /(^|\. )envoi de \d|vous avez envoye \d/,
    // 'au 9000…(NAME)', 'a NAME (9000…)', or just 'au 9000…'
    (t) => ({ counterpart: clean((t.match(/ au \d+ ?\(([^)]+)\)/i) || t.match(/ a ([^(,]+?) \(\d+\)/i) || t.match(/ au (\d+)/i) || [])[1]) })],
  ['receive', 'CREDIT', /montant recu ?: ?\d|vous a envoye \d|vous a fait un virement de \d|vous avez recu \d/,
    (t) => ({ counterpart: clean((
      t.match(/de ?: ?([^(]+)\(/i) ||
      t.match(/(?:^|\. )([^.]+?) \([^)]*\) vous a/i) ||
      t.match(/ du \+?\d+ ?\(([^)]+)\)/i) ||
      [null, agent(t, 'de')])[1]) })],
  ['withdraw', 'DEBIT', /vous avez retire \d/,
    (t) => ({ counterpart: clean(agent(t, 'aupres de')) })],
  ['deposit', 'CREDIT', /(^|\. )depot de \d|effectue un depot de \d/,
    (t) => ({ counterpart: clean(agent(t, 'chez')) })],
  ['payment', 'DEBIT', /vous avez paye \d|(^|\. )paiement de \d/,
    // 'au marchand 300001 (NAME)', or 'a Forfait Internet Yas (…)'
    (t) => ({ counterpart: clean((t.match(/ au marchand \d+ \(([^)]+)\)/i) || t.match(/ (?:a|au) (.+?) ?\(/i) || [])[1]) })],
  ['airtime', 'DEBIT', /vous avez recharge le forfait|vous avez recharge \d[\d ]* fcfa sur le/,
    (t) => ({ counterpart: clean((t.match(/forfait (\S+)/i) || [])[1]) })],
]

export function isMixxSender(sender) {
  return SENDERS.test(String(sender || '')) && !AD_SENDERS.test(String(sender || '').trim())
}

export function parseMixxSms(sender, body) {
  if (!isMixxSender(sender)) return null
  const text = plain(body)
  const low = text.toLowerCase()
  const ref = (text.match(/ref\s*:?\s*(\d{6,})/i) || [])[1] || null
  if (!ref) return null
  // Not a money movement on this wallet
  if (/solde insuffisant|n a pas abouti|^(?:tmoney devient mixx by yas\. ?)?le solde de votre compte/.test(low)) return null
  if (/vous avez recu (le forfait|une recharge)/.test(low)) return null

  for (const [kind, flow, pattern, extract] of RULES) {
    if (!pattern.test(low)) continue
    const am = low.match(new RegExp('(?:envoi de|montant recu ?: ?|vous avez recu|vous avez envoye|vous a envoye|virement de|retire|depot de|paye|paiement de|transfere|recharge) ?' + AMOUNT + ' ?f', 'i'))
      || low.match(new RegExp('\\(' + AMOUNT + ' fcfa[^)]*\\)'))
    const amount = am ? toInt(am[1]) : null
    if (!amount) return null
    const { date, time } = parseDate(text)
    return {
      kind,
      flow,
      amount,
      fees: flow === 'CREDIT' ? 0 : parseFees(low),
      balance: parseBalance(text),
      ref,
      date,
      time,
      counterpart: null,
      bank: null,
      ...extract(text),
    }
  }
  return null
}
