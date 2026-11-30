/* Bottom sheet of the Mixx SMS detection (mockup mockups-v2/mixx-sms.html).
   Step "list": one detection (Ignorer / Vérifier) or several (each row opens
   its form, « Tout ignorer »). Step "bank": the first Pass Mixx transfer of a
   bank account asks which Argo account it is (or « Aucun de mes comptes »).
   Nothing is written here: the parent saves the choice and opens the form. */
import { View, Text, Pressable, Modal, ScrollView, StyleSheet } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useTheme, fonts, radius } from '../theme/tokens'
import { useT } from '../i18n'
import { fmtDate, fmtNumber, today } from '../utils/format'
import { describe, bankLabel, isBankTransfer } from '../sms/detect'
import { Amount, LogoTile } from './v2'

const KIND_ICONS = {
  send: 'arrow-up', receive: 'arrow-down', withdraw: 'cash-outline', deposit: 'arrow-down',
  payment: 'cart-outline', airtime: 'wifi-outline', bank_to_mixx: 'swap-horizontal', mixx_to_bank: 'swap-horizontal',
}

function DetectionRow({ tx, mixxAccount, onPress }) {
  const { colors } = useTheme()
  const t = useT()
  const bank = isBankTransfer(tx)
  const credit = tx.flow === 'CREDIT'
  const tone = bank ? colors.ink : credit ? colors.success : colors.danger
  const when = tx.date === today() && tx.time ? t('mixx.today', { time: tx.time }) : [fmtDate(tx.date), tx.time].filter(Boolean).join(' ')
  const where = bank
    ? `${t('mixx.bankRow', { label: bankLabel(tx.bank) })} ${tx.kind === 'bank_to_mixx' ? '→' : '←'} ${mixxAccount?.name ?? ''}`
    : `${when} · ${mixxAccount?.name ?? ''}`
  const fees = tx.fees ? fmtNumber(tx.fees) : null
  const content = (
    <>
      <View style={[styles.kico, { backgroundColor: colors.surface }]}>
        <Ionicons name={KIND_ICONS[tx.kind] || 'swap-horizontal'} size={20} color={tone} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={2} style={[styles.dt, { color: colors.ink }]}>{describe(tx, t)}</Text>
        <Text numberOfLines={1} style={[styles.ds, { color: colors.muted }]}>{where}</Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        {bank ? (
          <Amount value={tx.amount} size={16} weight="bold" />
        ) : (
          <Amount value={credit ? tx.amount : tx.amount + tx.fees} type={credit ? 'CREDIT' : 'DEBIT'} size={16} weight="bold" />
        )}
        {fees ? (
          <Text style={[styles.sub, { color: colors.muted }]}>
            {bank ? t('mixx.feesExtra', { fees }) : t('mixx.feesIncluded', { fees })}
          </Text>
        ) : null}
      </View>
      {onPress ? <Ionicons name="chevron-forward" size={18} color={colors.muted} /> : null}
    </>
  )
  const cardStyle = [styles.card, { backgroundColor: colors.surface2 }]
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [cardStyle, pressed && { opacity: 0.8 }]}>
      {content}
    </Pressable>
  ) : (
    <View style={cardStyle}>{content}</View>
  )
}

function TextButton({ label, onPress }) {
  const { colors } = useTheme()
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.btn, pressed && { backgroundColor: colors.surface2 }]}>
      <Text style={[styles.btnText, { color: colors.ink }]}>{label}</Text>
    </Pressable>
  )
}

function PrimaryButton({ label, onPress }) {
  const { colors } = useTheme()
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.btn, { backgroundColor: pressed ? colors.primary600 : colors.primary }]}>
      <Text style={[styles.btnText, { color: colors.primaryInk }]}>{label}</Text>
    </Pressable>
  )
}

export function MixxDetectSheet({ visible, items, bankStep, accounts, mixxAccount, onCheck, onIgnore, onIgnoreAll, onPickBank, onClose }) {
  const { colors } = useTheme()
  const t = useT()
  const insets = useSafeAreaInsets()
  const many = items.length > 1

  let body = null
  if (bankStep) {
    const incoming = bankStep.kind === 'bank_to_mixx'
    const label = bankLabel(bankStep.bank)
    const others = accounts.filter((a) => String(a.id) !== String(mixxAccount?.id))
    body = (
      <>
        <Text style={[styles.title, { color: colors.ink, paddingHorizontal: 24 }]}>{t('mixx.bankTitle')}</Text>
        <Text style={[styles.sheetSub, { color: colors.muted }]}>{t(incoming ? 'mixx.bankSubIn' : 'mixx.bankSubOut', { label })}</Text>
        <ScrollView style={{ maxHeight: 360 }}>
          {others.map((a) => (
            <Pressable key={a.id} onPress={() => onPickBank(a.id)} accessibilityRole="button" style={({ pressed }) => [styles.srow, pressed && { backgroundColor: colors.surface2 }]}>
              <LogoTile operatorId={a.operator_id} name={a.name} color={a.color} icon={a.type === 'PHYSICAL' ? 'cash-outline' : undefined} size={40} />
              <Text numberOfLines={1} style={[styles.srowT, { color: colors.ink }]}>{a.name}</Text>
              <Amount value={a.current_balance ?? 0} size={14} />
            </Pressable>
          ))}
          <Pressable onPress={() => onPickBank('none')} accessibilityRole="button" style={({ pressed }) => [styles.srow, pressed && { backgroundColor: colors.surface2 }]}>
            <View style={[styles.kico, { backgroundColor: colors.surface2 }]}>
              <Ionicons name="help-outline" size={20} color={colors.content} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.srowT, { color: colors.content }]}>{t('mixx.bankNone')}</Text>
              <Text style={[styles.ds, { color: colors.muted }]}>{t(incoming ? 'mixx.bankNoneIn' : 'mixx.bankNoneOut', { account: mixxAccount?.name ?? '' })}</Text>
            </View>
          </Pressable>
        </ScrollView>
      </>
    )
  } else if (items.length) {
    body = (
      <View style={{ paddingHorizontal: 24 }}>
        <View style={styles.eyebrow}>
          <Ionicons name="chatbox-ellipses" size={18} color={colors.primary600} />
          <Text style={[styles.eyebrowText, { color: colors.muted }]}>{t('mixx.eyebrow')}</Text>
        </View>
        <Text style={[styles.title, { color: colors.ink }]}>
          {many ? t('mixx.detectedMany', { n: items.length }) : t('mixx.detectedOne')}
        </Text>
        {many ? (
          <>
            <ScrollView style={{ maxHeight: 380, marginTop: 12 }} contentContainerStyle={{ gap: 8 }}>
              {items.map((tx) => (
                <DetectionRow key={tx.ref} tx={tx} mixxAccount={mixxAccount} onPress={() => onCheck(tx)} />
              ))}
            </ScrollView>
            <Text style={[styles.hint, { color: colors.muted }]}>{t('mixx.tapToCheck')}</Text>
            <View style={styles.acts}><TextButton label={t('mixx.ignoreAll')} onPress={onIgnoreAll} /></View>
          </>
        ) : (
          <>
            <View style={{ marginTop: 14 }}><DetectionRow tx={items[0]} mixxAccount={mixxAccount} /></View>
            <View style={styles.acts}>
              <TextButton label={t('mixx.ignore')} onPress={() => onIgnore(items[0])} />
              <PrimaryButton label={t('mixx.check')} onPress={() => onCheck(items[0])} />
            </View>
          </>
        )}
      </View>
    )
  }

  return (
    <Modal visible={visible && !!body} transparent animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]} onPress={onClose} accessibilityLabel={t('common.close')} />
      <View style={[styles.sheet, { backgroundColor: colors.surface, paddingBottom: 20 + insets.bottom }]}>
        <View style={[styles.grab, { backgroundColor: colors.faint }]} />
        {body}
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingTop: 8 },
  grab: { width: 32, height: 4, borderRadius: 2, alignSelf: 'center', marginTop: 4, marginBottom: 12, opacity: 0.6 },
  eyebrow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  eyebrowText: { fontFamily: fonts.semibold, fontSize: 13 },
  title: { fontFamily: fonts.semibold, fontSize: 18, marginTop: 6 },
  sheetSub: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, paddingHorizontal: 24, paddingTop: 6, paddingBottom: 10 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18 },
  kico: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  dt: { fontFamily: fonts.semibold, fontSize: 15 },
  ds: { fontFamily: fonts.regular, fontSize: 12, marginTop: 2 },
  sub: { fontFamily: fonts.regular, fontSize: 11, marginTop: 2 },
  hint: { fontFamily: fonts.regular, fontSize: 12, paddingTop: 12 },
  acts: { flexDirection: 'row', gap: 8, paddingTop: 18 },
  btn: { flex: 1, height: 48, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontFamily: fonts.semibold, fontSize: 15 },
  srow: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 24, paddingVertical: 8 },
  srowT: { flex: 1, fontFamily: fonts.medium, fontSize: 15 },
})
