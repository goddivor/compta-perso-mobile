// Mixx SMS detection settings (Settings › Avancé › SMS Mixx), mockup
// mockups-v2/mixx-sms.html. Hidden until 7 taps on the version in About.
// Turning it on: Argo's explanation, then Android's READ_SMS permission;
// only SMS received after that moment are offered. Refused: the switch stays
// off and a card opens the app settings. Turning it off deletes nothing.
// The Mixx account is picked automatically when one account uses the Mixx by
// Yas operator. Bank accounts met in Pass Mixx SMS can be re-linked here.
// Everything stays on this phone (src/sms/store.js).
import { useCallback, useEffect, useState } from 'react'
import { View, Text, ScrollView, Pressable, Alert, Linking, StyleSheet } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useIsFocused } from '@react-navigation/native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useTheme, fonts, radius } from '../theme/tokens'
import { useI18n } from '../i18n'
import { listAccounts } from '../db/database'
import { SectionCard } from '../components/SettingsRow'
import { ConfirmDialog, Select, LogoTile } from '../components/v2'
import { LockSwitch } from '../components/lock/LockKit'
import { getMixxConfig, updateMixxConfig, setBankAccount, subscribeMixxConfig } from '../sms/store'
import { isAvailable, hasSmsPermission, requestSmsPermission, resolveMixxAccount, bankLabel } from '../sms/detect'

const NONE = 'none'

export default function MixxSmsScreen() {
  const { colors } = useTheme()
  const { t, locale } = useI18n()
  const isFocused = useIsFocused()
  const [config, setConfig] = useState(null)
  const [accounts, setAccounts] = useState([])
  const [refused, setRefused] = useState(false)
  const [asking, setAsking] = useState(false)

  const reload = useCallback(async () => {
    const accs = listAccounts()
    setAccounts(accs)
    let cfg = await getMixxConfig()
    const auto = resolveMixxAccount(cfg, accs)
    if (auto && String(auto) !== String(cfg.accountId)) cfg = await updateMixxConfig({ accountId: auto })
    // Permission withdrawn from the phone settings: the option reads as off
    if (cfg.enabled && !(await hasSmsPermission())) {
      cfg = await updateMixxConfig({ enabled: false })
      setRefused(true)
    }
    setConfig(cfg)
  }, [])

  useEffect(() => { if (isFocused) reload() }, [isFocused, reload])
  useEffect(() => subscribeMixxConfig(setConfig), [])

  if (!config) return <View style={{ flex: 1, backgroundColor: colors.bg }} />

  const on = !!config.enabled
  const mixxAccountId = config.accountId && accounts.some((a) => String(a.id) === String(config.accountId)) ? config.accountId : null
  const accountLeading = (a) => (
    <LogoTile operatorId={a.operator_id} name={a.name} color={a.color} icon={a.type === 'PHYSICAL' ? 'cash-outline' : undefined} size={32} />
  )
  const accountOptions = accounts.map((a) => ({ value: a.id, label: a.name, leading: accountLeading(a) }))
  const bankOptions = [
    ...accounts.filter((a) => String(a.id) !== String(mixxAccountId)).map((a) => ({ value: a.id, label: a.name, leading: accountLeading(a) })),
    { value: NONE, label: t('mixx.bankNoneShort') },
  ]
  const banks = Object.entries(config.banks || {})
  const sinceLabel = config.since ? new Date(config.since).toLocaleDateString(locale, { day: 'numeric', month: 'long' }) : ''

  const toggle = () => {
    if (on) {
      updateMixxConfig({ enabled: false })
      return
    }
    if (!isAvailable()) {
      Alert.alert(t('mixx.title'), t('mixx.unavailable'))
      return
    }
    if (!mixxAccountId) {
      Alert.alert(t('mixx.title'), t('mixx.accountNeeded'))
      return
    }
    setAsking(true)
  }

  const allow = async () => {
    setAsking(false)
    try {
      const r = await requestSmsPermission()
      if (r !== 'granted') {
        setRefused(true)
        return
      }
      setRefused(false)
      // A new start each time: SMS received while it was off are never offered
      await updateMixxConfig({ enabled: true, since: Date.now(), accountId: mixxAccountId })
    } catch (e) {
      Alert.alert(t('common.error'), e.message)
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['bottom']}>
      <ScrollView contentContainerStyle={{ paddingVertical: 16, paddingBottom: 40, gap: 12 }}>
        <SectionCard>
          <Pressable
            onPress={toggle}
            accessibilityRole="switch"
            accessibilityLabel={t('mixx.enable')}
            accessibilityState={{ checked: on }}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surface2 }]}
          >
            <View style={[styles.tile, { backgroundColor: colors.surface2 }]}>
              <Ionicons name="chatbox-ellipses-outline" size={20} color={colors.content} />
            </View>
            <Text style={[styles.rowTitle, { color: colors.ink }]}>{t('mixx.enable')}</Text>
            <LockSwitch value={on} />
          </Pressable>
        </SectionCard>
        <Text style={[styles.help, { color: colors.muted }]}>{t('mixx.help')}</Text>

        {refused && !on ? (
          <View style={[styles.note, { backgroundColor: colors.surface }]}>
            <Ionicons name="alert-circle-outline" size={22} color={colors.warning} />
            <View style={{ flex: 1, gap: 10 }}>
              <Text style={[styles.noteText, { color: colors.content }]}>{t('mixx.refused')}</Text>
              <Pressable onPress={() => Linking.openSettings()} accessibilityRole="button" style={({ pressed }) => [styles.tonal, { backgroundColor: pressed ? colors.line : colors.surface2 }]}>
                <Text style={[styles.tonalText, { color: colors.ink }]}>{t('mixx.openSettings')}</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={[styles.note, { backgroundColor: colors.surface }]}>
            <Ionicons name="shield-checkmark-outline" size={22} color={colors.success} />
            <Text style={[styles.noteText, { color: colors.content, flex: 1 }]}>{t('mixx.privacy')}</Text>
          </View>
        )}

        <View style={styles.block}>
          <Select
            label={t('mixx.account')}
            value={mixxAccountId ?? undefined}
            options={accountOptions}
            placeholder={t('mixx.accountPick')}
            onChange={(v) => updateMixxConfig({ accountId: v })}
          />
        </View>

        <View style={styles.block}>
          <Text style={[styles.section, { color: colors.ink }]}>{t('mixx.banks')}</Text>
          {banks.length ? (
            banks.map(([bank, accountId]) => (
              <Select
                key={bank}
                label={t('mixx.bankRow', { label: bankLabel(bank) })}
                value={accountId}
                options={bankOptions}
                onChange={(v) => setBankAccount(bank, v)}
              />
            ))
          ) : (
            <View style={[styles.empty, { backgroundColor: colors.surface }]}>
              <Text style={[styles.noteText, { color: colors.muted }]}>{t('mixx.banksEmpty')}</Text>
            </View>
          )}
        </View>

        {on && sinceLabel ? <Text style={[styles.help, { color: colors.muted }]}>{t('mixx.since', { date: sinceLabel })}</Text> : null}
      </ScrollView>

      <ConfirmDialog
        visible={asking}
        tone="primary"
        icon="chatbox-ellipses-outline"
        title={t('mixx.askTitle')}
        body={t('mixx.askBody')}
        confirmLabel={t('mixx.continue')}
        onConfirm={allow}
        onCancel={() => setAsking(false)}
      />
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  row: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 10 },
  tile: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { flex: 1, fontFamily: fonts.medium, fontSize: 15 },
  help: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, marginHorizontal: 20 },
  note: { marginHorizontal: 16, padding: 16, borderRadius: radius.xl, flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  noteText: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19 },
  tonal: { alignSelf: 'flex-start', height: 40, paddingHorizontal: 14, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  tonalText: { fontFamily: fonts.semibold, fontSize: 14 },
  block: { marginHorizontal: 16, marginTop: 8, gap: 10 },
  section: { fontFamily: fonts.semibold, fontSize: 15 },
  empty: { padding: 14, borderRadius: radius.xl },
})
