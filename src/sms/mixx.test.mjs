/* Tests for the Mixx SMS parser. Run: node --test src/sms/
   Every example below follows a real Mixx template (Togo, 2025–2026) with
   FICTITIOUS names, numbers and references — never paste a real SMS here. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseMixxSms, isMixxSender } from './mixx.js'

const tail = ' Tente de gagner une voiture en cumulant un max de points sur l\'app Mixx : http://bit.ly/mixxapp'

const cases = [
  ['send, current format', 'Mixx Togo',
    'Envoi de 2 100 FCFA au 90000001(AMA), 29-11-26 08:10. Frais: 0 FCFA. Nouveau solde Mixx: 338 FCFA. Ref: 10000000001.' + tail,
    { kind: 'send', flow: 'DEBIT', amount: 2100, fees: 0, balance: 338, ref: '10000000001', date: '2026-11-29', time: '08:10', counterpart: 'AMA' }],
  ['send to a named recipient', 'Mixx Togo',
    'Envoi de 5 000 FCFA à KOFI MENSAH (90000002), le 12-10-26 09:30. Frais: 50 FCFA. Solde Mixx: 1 200 FCFA. Ref: 10000000002.',
    { kind: 'send', flow: 'DEBIT', amount: 5000, fees: 50, balance: 1200, counterpart: 'KOFI MENSAH' }],
  ['send, old Mixx By Yas format', 'Mixx By Yas',
    'Vous avez envoyé 3000 FCFA au 90000003, le 10-08-25 14:02. Frais: 30 FCFA. Nouveau solde Mixx by Yas: 700 FCFA. Ref:10000000003.',
    { kind: 'send', flow: 'DEBIT', amount: 3000, fees: 30, balance: 700, date: '2025-08-10', counterpart: '90000003' }],
  ['money received', 'Mixx Togo',
    'Montant reçu : 500 FCFA. De : AMA(90000001) , 22-11-26 19:22. Nouveau solde Mixx: 4 037 FCFA. Ref :10000000004.' + tail,
    { kind: 'receive', flow: 'CREDIT', amount: 500, fees: 0, balance: 4037, counterpart: 'AMA', date: '2026-11-22', time: '19:22' }],
  ['money received, TMoney era', 'Mixx By Yas',
    'TMoney devient Mixx By Yas. KOFI (90000002) vous a envoyé 1500 FCFA, le 02-07-25 11:00. Nouveau solde Mixx by Yas:2500 FCFA. Ref: 10000000005.',
    { kind: 'receive', flow: 'CREDIT', amount: 1500, balance: 2500, counterpart: 'KOFI' }],
  ['bank transfer received', 'Mixx Togo',
    'KOFI MENSAH (90000002) vous a fait un virement de 20 000 FCFA, le 05/03/26 16:45. Nouveau solde Mixx: 21 000 FCFA. Ref: 10000000006.',
    { kind: 'receive', flow: 'CREDIT', amount: 20000, date: '2026-03-05', counterpart: 'KOFI MENSAH' }],
  ['withdrawal with refunded fees', 'Mixx Togo',
    'Vous avez retire 10 000 FCFA auprès de l\'agent 2000001(BOUTIQUE AMA), le 03-10-26 18:00. Frais: 100 FCFA. Frais remboursés: 30 FCFA. Nouveau solde: 900 FCFA. Ref: 10000000007.',
    { kind: 'withdraw', flow: 'DEBIT', amount: 10000, fees: 70, balance: 900, counterpart: 'BOUTIQUE AMA' }],
  ['deposit at an agent', 'Mixx Togo',
    'Dépôt de 15 000 FCFA chez l\'agent 2000002(ETS KOFI), le 25-11-26 13:07. Frais: 0 FCFA. Nouveau solde Mixx : 18 037 FCFA . Ref: 10000000008.' + tail,
    { kind: 'deposit', flow: 'CREDIT', amount: 15000, balance: 18037, counterpart: 'ETS KOFI' }],
  ['merchant payment', 'Mixx Togo',
    'Vous avez payé 2 500 FCFA au marchand 300001 (SUPERMARCHE AMA), le 14-09-26 10:05. Frais: 0 FCFA. Votre nouveau solde Mixx : 1 000 FCFA. Ref: 10000000009.',
    { kind: 'payment', flow: 'DEBIT', amount: 2500, fees: 0, balance: 1000, counterpart: 'SUPERMARCHE AMA' }],
  ['data plan payment', 'Mixx Togo',
    'Paiement de 15 000 FCFA a Forfait Internet Yas (01419, string) le 25-11-26 13:18. Frais: 0 FCFA (0 FCFA remboursés). Nouveau solde: 3 037 FCFA. Ref: 10000000010.' + tail,
    { kind: 'payment', flow: 'DEBIT', amount: 15000, fees: 0, balance: 3037, counterpart: 'Forfait Internet Yas' }],
  ['data plan bought for a number', 'Mixx Togo',
    'Vous avez recharge le forfait NET599+ (599 FCFA) pour le 90000001, le 29-11-26 07:31. Frais: 0 FCFA. Nouveau solde: 2 438 FCFA. Ref: 10000000011.',
    { kind: 'airtime', flow: 'DEBIT', amount: 599, balance: 2438, counterpart: 'NET599+' }],
  ['airtime top-up', 'Mixx Togo',
    'Vous avez rechargé 1 000 FCFA sur le 90000001, le 10-03-26 08:00. Frais: 0 FCFA. Nouveau solde: 500 FCFA. Ref: 10000000012.',
    { kind: 'airtime', flow: 'DEBIT', amount: 1000, balance: 500 }],
  ['bank to Mixx (Pass Mixx), fees on the bank side', 'Mixx By Yas',
    'Transaction reussie. Vous avez transferé 11000 FCFA, du compte 80000000001 vers le 90000001 (AMA KOFI), le 11/11/25 18:41. Frais: 220 FCFA. Nouveau solde Mixx: 16123 FCFA. Ref: 10000000013',
    { kind: 'bank_to_mixx', flow: 'TRANSFER_IN', amount: 11000, fees: 220, balance: 16123, bank: '80000000001', date: '2025-11-11' }],
  ['bank to Mixx with null fees', 'Mixx Togo',
    'Transaction reussie. Vous avez transferé 5000 FCFA, du compte 80000000001 vers le 90000001 (AMA KOFI), le 02/08/26 09:00. Frais: null FCFA. Nouveau solde Mixx: 6000 FCFA. Ref: 10000000014.',
    { kind: 'bank_to_mixx', flow: 'TRANSFER_IN', amount: 5000, fees: 0 }],
  ['Ecobank to Mixx', 'Mixx Togo',
    'Transaction reussie. Vous avez transferé 7000 FCFA, du compte ECOBANK MBANKING vers le 90000001, le 20-09-26 12:00. Ref: 10000000015',
    { kind: 'bank_to_mixx', flow: 'TRANSFER_IN', amount: 7000, bank: 'ECOBANK MBANKING' }],
  ['Mixx to bank', 'Mixx Togo',
    'Transaction reussie. Vous avez transferé 3000 FCFA vers le compte 80000000001, le 15/03/26 10:10. Frais: 0 FCFA. Nouveau solde Mixx : 2 000 FCFA. Ref: 10000000016.',
    { kind: 'mixx_to_bank', flow: 'TRANSFER_OUT', amount: 3000, bank: '80000000001' }],
  ['data plan for own number, doubled currency', 'Mixx Togo',
    'Vous avez recharge le forfait NET599+ (599 FCFA FCFA) pour votre numéro, le 25-06-26 08:34. Frais: 0 FCFA FCFA. Nouveau solde: 11 FCFA FCFA. Ref: 10000000017',
    { kind: 'airtime', flow: 'DEBIT', amount: 599, balance: 11, date: '2026-06-25' }],
  ['money received, date without time', 'Mixx Togo',
    'Vous avez reçu 4 000 FCFA du +22890000002 (KOFI) le 03-02-26. Votre nouveau solde Mixx : 4 500 FCFA. Ref: 10000000018.',
    { kind: 'receive', flow: 'CREDIT', amount: 4000, balance: 4500, date: '2026-02-03', time: null, counterpart: 'KOFI' }],
  ['money received from an agent', 'Mixx Togo',
    'Vous avez reçu 2 000 FCFA de l\'agent 2000003(ETS AMA), le 04-02-26 09:15. Frais d\'envoi: 20 FCFA. Votre nouveau solde Mixx: 2 100 FCFA. Ref: 10000000019.',
    { kind: 'receive', flow: 'CREDIT', amount: 2000, fees: 0, counterpart: 'ETS AMA' }],
  ['deposit, long wording', 'Mixx By Yas',
    'TMoney devient Mixx By Yas. Vous avez effectué un dépôt de 3 000 FCFA chez l\'agent ETS KOFI(2000004), le 01-07-25 10:00. Frais: 0 FCFA. Nouveau solde : 3 100 FCFA . Ref: 10000000023.',
    { kind: 'deposit', flow: 'CREDIT', amount: 3000, balance: 3100, counterpart: 'ETS KOFI' }],
]

for (const [name, sender, body, expected] of cases) {
  test(name, () => {
    const got = parseMixxSms(sender, body)
    assert.ok(got, 'expected a transaction')
    for (const [k, v] of Object.entries(expected)) assert.equal(got[k], v, k)
  })
}

const ignored = [
  ['balance check', 'Mixx Togo', 'Le solde de votre compte Mixx est 16123 FCFA au 11/11/25 18:41. Ref: 10000000020.'],
  ['bank balance via Pass Mixx', 'Mixx By Yas', 'Le solde de votre compte 80000000001 au 12/11/25 17:57 est: 214755 FCFA. Solde avec decouvert : 214755 F CFA..'],
  ['data plan received', 'Mixx Togo', 'Vous avez recu le forfait NET599+ (599 FCFA) du 90000001, le 29-11-26 07:31 Ref: 10000000011.'],
  ['airtime received', 'Mixx Togo', 'Vous avez recu une recharge de 500 FCFA du 90000001, le 10-03-26 08:00. Ref: 10000000021.'],
  ['failure', 'Mixx By Yas', 'Votre demande n a pas abouti, Pour toute information, contactez le 888'],
  ['insufficient balance', 'Mixx Togo', 'Votre solde est insuffisant pour effectuer cette transaction, veuillez recharger votre compte et ressayer.'],
  ['ad', 'Mixx Togo', 'Tu envoies déjà de l\'argent avec Mixx. Tu peux aussi payer CEET, CashPower, TDE, Canal+ et plus. Stop*801#'],
  ['ad sender', 'Mixx App', 'Envoi de 2 100 FCFA au 90000001(AMA), 29-11-26 08:10. Frais: 0 FCFA. Ref: 10000000001.'],
  ['other sender', 'ORABANK', 'Envoi de 2 100 FCFA au 90000001(AMA), 29-11-26 08:10. Frais: 0 FCFA. Ref: 10000000001.'],
  ['unknown wording', 'Mixx Togo', 'Opération spéciale de 2 000 FCFA effectuée le 29-11-26 08:10. Ref: 10000000022.'],
]

for (const [name, sender, body] of ignored) {
  test(`ignored: ${name}`, () => assert.equal(parseMixxSms(sender, body), null))
}

test('senders', () => {
  assert.equal(isMixxSender('Mixx Togo'), true)
  assert.equal(isMixxSender('MIXX BY YAS'), true)
  assert.equal(isMixxSender('Alerte Mixx'), false)
  assert.equal(isMixxSender('Yas Togo'), false)
})
