// App entry: loads Poppins, opens the local database, then mounts the
// navigation tree (bottom tabs + native stack for the form screens).
// Theme: ThemeProvider (system / forced light / forced dark, persisted).
// Perf: tabs are lazy and frozen when blurred; inactive screens detached.
// Currency: the label of every amount is resolved at boot from the profile
// (CurrencyProvider keeps it in step with later profile changes).
// Onboarding gate: while the profile has no currency, the Onboarding route
// opens on top of the tabs at launch (owner's upgraded data included); the
// update sheet and the Drive auto-backup wait until the profile is complete.
// Registry: checked for an update at start-up when the last check is > 24 h old.
// App lock (optional): LockProvider shows the lock screen above the whole
// navigation at launch and on return once the delay has passed; the update
// sheet waits while the app is locked.
// Mixx SMS detection (hidden option): useMixxDetection offers the pending
// Mixx transactions once the profile is ready and the app unlocked.
// Launch: LaunchSplash (Argo logo animation) covers the boot; the app mounts
// under it once the logo is drawn, then the splash opens onto it.
import { useEffect, useState } from 'react'
import { View, Text, useColorScheme } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { NavigationContainer, DefaultTheme, DarkTheme, useNavigationContainerRef } from '@react-navigation/native'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import Ionicons from '@expo/vector-icons/Ionicons'
import {
  useFonts,
  Poppins_400Regular,
  Poppins_500Medium,
  Poppins_600SemiBold,
  Poppins_700Bold,
  Poppins_800ExtraBold,
} from '@expo-google-fonts/poppins'

import { ThemeProvider, useTheme, fonts, palettes } from './src/theme/tokens'
import { I18nProvider, useT, t } from './src/i18n'
import { getDb, getProfile, listAccounts } from './src/db/database'
import { AppProvider, useRefresh } from './src/context/AppContext'
import { FiltersProvider } from './src/context/FiltersContext'
import { PrivacyProvider } from './src/context/PrivacyContext'
import { LockProvider, useLock } from './src/context/LockContext'
import { CurrencyProvider, resolveProfileCurrencyLabel } from './src/context/CurrencyContext'
import { setCurrencyLabel } from './src/utils/format'
import { checkRegistry, subscribeRegistry, STARTUP_INTERVAL_MS } from './src/registry'
import FilterScreen from './src/screens/FilterScreen'
import HomeScreen from './src/screens/HomeScreen'
import TransactionsScreen from './src/screens/TransactionsScreen'
import TransactionFormScreen from './src/screens/TransactionFormScreen'
import StatsScreen from './src/screens/StatsScreen'
import ReportScreen from './src/screens/ReportScreen'
import SettingsScreen from './src/screens/SettingsScreen'
import AccountsListScreen from './src/screens/AccountsListScreen'
import CategoriesScreen from './src/screens/CategoriesScreen'
import SyncScreen from './src/screens/SyncScreen'
import GoogleBackupScreen from './src/screens/GoogleBackupScreen'
import ThemeScreen from './src/screens/ThemeScreen'
import AccountFormScreen from './src/screens/AccountFormScreen'
import CategoryFormScreen from './src/screens/CategoryFormScreen'
import ForecastScreen from './src/screens/ForecastScreen'
import ForecastSessionScreen from './src/screens/ForecastSessionScreen'
import AboutScreen from './src/screens/AboutScreen'
import LanguageScreen from './src/screens/LanguageScreen'
import OnboardingScreen from './src/screens/OnboardingScreen'
import FeeRuleFormScreen from './src/screens/FeeRuleFormScreen'
import LockSettingsScreen from './src/screens/LockSettingsScreen'
import UpdateModal from './src/components/UpdateModal'
import { LaunchSplash } from './src/components/LaunchSplash'
import { MixxDetectSheet } from './src/components/MixxDetectSheet'
import { useMixxDetection } from './src/sms/useMixxDetection'
import MixxSmsScreen from './src/screens/MixxSmsScreen'
import { getStartupUpdate, dismissUpdateVersion } from './src/updates/updater'
import { maybeAutoBackup } from './src/backup/googleDrive'

const Tab = createBottomTabNavigator()
const Stack = createNativeStackNavigator()

const TAB_ICONS = {
  HomeTab: ['home', 'home-outline'],
  TransactionsTab: ['swap-vertical', 'swap-vertical-outline'],
  StatsTab: ['stats-chart', 'stats-chart-outline'],
  ReportTab: ['bar-chart', 'bar-chart-outline'],
  SettingsTab: ['settings', 'settings-outline'],
}

function Tabs() {
  const { colors } = useTheme()
  const t = useT()
  return (
    <Tab.Navigator
      detachInactiveScreens
      screenOptions={({ route }) => ({
        headerShown: false,
        lazy: true,
        freezeOnBlur: true,
        tabBarActiveTintColor: colors.tabActive,
        tabBarInactiveTintColor: colors.tabInactive,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.line,
        },
        tabBarHideOnKeyboard: true,
        // One line that shrinks to fit a narrow tab ('Transactions' on a
        // small phone or a large system font) instead of being truncated
        tabBarLabel: ({ color, children }) => (
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
            style={{ fontFamily: fonts.medium, fontSize: 10, color, textAlign: 'center', maxWidth: '100%', paddingHorizontal: 2 }}
          >
            {children}
          </Text>
        ),
        tabBarIcon: ({ focused, color }) => (
          <Ionicons name={TAB_ICONS[route.name][focused ? 0 : 1]} size={21} color={color} />
        ),
      })}
    >
      <Tab.Screen name="HomeTab" component={HomeScreen} options={{ title: t('tabs.home') }} />
      <Tab.Screen name="TransactionsTab" component={TransactionsScreen} options={{ title: t('tabs.transactions') }} />
      <Tab.Screen name="StatsTab" component={StatsScreen} options={{ title: t('tabs.stats') }} />
      <Tab.Screen name="ReportTab" component={ReportScreen} options={{ title: t('tabs.report') }} />
      <Tab.Screen name="SettingsTab" component={SettingsScreen} options={{ title: t('tabs.settings') }} />
    </Tab.Navigator>
  )
}

// Launch route stack: the tabs, plus Onboarding on top when the profile has
// no currency (2 steps when accounts exist, 3 with the account step)
function launchState() {
  try {
    if (!getProfile().missing) return undefined
    const withAccountStep = listAccounts().length === 0
    return { index: 1, routes: [{ name: 'Tabs' }, { name: 'Onboarding', params: { withAccountStep } }] }
  } catch (e) {
    console.warn('onboarding gate: profile read failed', e)
    return undefined
  }
}

// True once onboarding is no longer needed (a read error counts as done,
// like launchState, so it never blocks the app)
function profileComplete() {
  try {
    return !getProfile().missing
  } catch {
    return true
  }
}

function Root() {
  const { colors, isDark } = useTheme()
  const t = useT()
  const [initialState] = useState(launchState)
  const { locked } = useLock()

  // Startup jobs below wait for a complete profile AND a closed Onboarding
  // (the profile is saved before the optional account step): nothing may
  // cover it. Re-checked on each navigation change (Onboarding ends with
  // navigation.reset).
  const [profileReady, setProfileReady] = useState(() => !initialState && profileComplete())
  const navRef = useNavigationContainerRef()
  const [updateOpen, setUpdateOpen] = useState(false)
  const mixx = useMixxDetection({ navRef, active: profileReady && !locked && !updateOpen })
  const onNavStateChange = (state) => {
    mixx.onNavChange()
    if (profileReady) return
    const onboardingOpen = !!state?.routes?.some((r) => r.name === 'Onboarding')
    if (!onboardingOpen && profileComplete()) setProfileReady(true)
  }

  // Silent update check (GitHub Releases) shortly after startup: when a
  // newer, non-dismissed version exists, open the in-app update sheet
  // (download + install without leaving the app).
  const [updateInfo, setUpdateInfo] = useState(null)
  // The Mixx detection sheet waits while the update sheet is up
  useEffect(() => { setUpdateOpen(!!updateInfo) }, [updateInfo])
  useEffect(() => {
    if (!profileReady) return undefined
    let alive = true
    const timer = setTimeout(() => {
      getStartupUpdate().then((info) => {
        if (alive && info) setUpdateInfo(info)
      })
    }, 3000)
    return () => { alive = false; clearTimeout(timer) }
  }, [profileReady])

  // A registry update of countries or currencies re-reads the amount format
  // (CurrencyProvider follows the data tick)
  const refresh = useRefresh()
  useEffect(() => subscribeRegistry((paths) => {
    if (paths.includes('data/countries.json') || paths.includes('data/currencies.json')) refresh()
  }), [refresh])

  // Registry update check at start-up when the last one is older than 24 h
  // (background, silent; operator screens also check on focus)
  useEffect(() => {
    const timer = setTimeout(() => {
      let iso2 = null
      try { iso2 = getProfile().country_iso2 || null } catch { iso2 = null }
      checkRegistry({ iso2, minInterval: STARTUP_INTERVAL_MS })
    }, 2000)
    return () => clearTimeout(timer)
  }, [])

  // Silent Google Drive auto-backup, deferred so it never slows startup:
  // runs only when an account is connected AND the chosen frequency is due
  // (open = always; daily/weekly = compared with the last backup date).
  // Fully silent: offline or expired-session errors are swallowed.
  useEffect(() => {
    if (!profileReady) return undefined
    const timer = setTimeout(() => { maybeAutoBackup() }, 8000)
    return () => clearTimeout(timer)
  }, [profileReady])

  const navTheme = {
    ...(isDark ? DarkTheme : DefaultTheme),
    colors: {
      ...(isDark ? DarkTheme.colors : DefaultTheme.colors),
      primary: colors.primary,
      background: colors.bg,
      card: colors.surface,
      text: colors.ink,
      border: colors.line,
    },
  }

  const stackHeader = {
    headerStyle: { backgroundColor: colors.surface },
    headerTintColor: colors.ink,
    headerTitleStyle: { fontFamily: fonts.semibold, fontSize: 16 },
    headerShadowVisible: false,
    contentStyle: { backgroundColor: colors.bg },
  }

  return (
    <NavigationContainer ref={navRef} theme={navTheme} initialState={initialState} onStateChange={onNavStateChange} onReady={mixx.onReady}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack.Navigator>
        <Stack.Screen name="Tabs" component={Tabs} options={{ headerShown: false }} />
        <Stack.Screen
          name="TransactionForm"
          component={TransactionFormScreen}
          options={{ title: t('nav.transaction'), ...stackHeader }}
        />
        <Stack.Screen
          name="Filter"
          component={FilterScreen}
          options={{ title: t('nav.filter'), presentation: 'modal', ...stackHeader }}
        />
        <Stack.Screen
          name="AccountsList"
          component={AccountsListScreen}
          options={{ title: t('nav.accounts'), ...stackHeader }}
        />
        <Stack.Screen
          name="Categories"
          component={CategoriesScreen}
          options={{ title: t('nav.categories'), ...stackHeader }}
        />
        <Stack.Screen
          name="Sync"
          component={SyncScreen}
          options={{ title: t('nav.sync'), ...stackHeader }}
        />
        <Stack.Screen
          name="GoogleBackup"
          component={GoogleBackupScreen}
          options={{ title: t('nav.googleBackup'), ...stackHeader }}
        />
        <Stack.Screen
          name="ThemeSettings"
          component={ThemeScreen}
          options={{ title: t('nav.theme'), ...stackHeader }}
        />
        <Stack.Screen
          name="LanguageSettings"
          component={LanguageScreen}
          options={{ title: t('nav.language'), ...stackHeader }}
        />
        <Stack.Screen
          name="AccountForm"
          component={AccountFormScreen}
          options={{ title: t('nav.account'), ...stackHeader }}
        />
        <Stack.Screen
          name="CategoryForm"
          component={CategoryFormScreen}
          options={{ title: t('nav.category'), ...stackHeader }}
        />
        <Stack.Screen
          name="Forecast"
          component={ForecastScreen}
          options={{ title: t('nav.forecast'), ...stackHeader }}
        />
        <Stack.Screen
          name="ForecastSession"
          component={ForecastSessionScreen}
          options={{ title: t('nav.forecastSession'), ...stackHeader }}
        />
        <Stack.Screen
          name="Onboarding"
          component={OnboardingScreen}
          options={{ title: t('nav.onboarding'), headerShown: false, gestureEnabled: false, contentStyle: { backgroundColor: colors.bg } }}
        />
        <Stack.Screen
          name="FeeRuleForm"
          component={FeeRuleFormScreen}
          options={{ title: t('nav.feeRule'), ...stackHeader }}
        />
        <Stack.Screen
          name="LockSettings"
          component={LockSettingsScreen}
          options={{ title: t('settings.lock'), ...stackHeader }}
        />
        <Stack.Screen
          name="About"
          component={AboutScreen}
          options={{ title: t('nav.about'), ...stackHeader }}
        />
        <Stack.Screen
          name="MixxSms"
          component={MixxSmsScreen}
          options={{ title: t('mixx.title'), ...stackHeader }}
        />
      </Stack.Navigator>

      <UpdateModal
        visible={!!updateInfo && !locked}
        info={updateInfo}
        onLater={() => {
          if (updateInfo) dismissUpdateVersion(updateInfo.latest)
          setUpdateInfo(null)
        }}
        onClose={() => setUpdateInfo(null)}
      />
      <MixxDetectSheet {...mixx.sheet} />
    </NavigationContainer>
  )
}

export default function App() {
  const system = useColorScheme() || 'light'
  const boot = system === 'dark' ? palettes.dark : palettes.light

  const [fontsLoaded] = useFonts({
    Poppins_400Regular,
    Poppins_500Medium,
    Poppins_600SemiBold,
    Poppins_700Bold,
    Poppins_800ExtraBold,
  })
  const [dbReady, setDbReady] = useState(false)
  const [dbError, setDbError] = useState(null)

  useEffect(() => {
    let alive = true
    try {
      getDb()
    } catch (e) {
      setDbError(e.message)
      return undefined
    }
    // Currency label of the amounts before the first render (registry file
    // cache only, never the network; the ISO code when not cached)
    resolveProfileCurrencyLabel({ cacheOnly: true })
      .catch(() => '')
      .then((label) => {
        if (!alive) return
        setCurrencyLabel(label)
        setDbReady(true)
      })
    return () => { alive = false }
  }, [])

  // The launch splash covers Poppins and database loading, then the app
  // mounts under it once the logo is drawn
  const bootReady = fontsLoaded && (dbReady || !!dbError)
  const [drawn, setDrawn] = useState(false)
  const [splashDone, setSplashDone] = useState(false)
  const splash = !splashDone && (
    <LaunchSplash start={bootReady} onDrawn={() => setDrawn(true)} onDone={() => setSplashDone(true)} />
  )

  let content = null
  if (bootReady && drawn && dbError) {
    content = (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30, backgroundColor: boot.bg }}>
        <Text style={{ color: boot.danger, textAlign: 'center' }}>
          {t('app.dbError', { message: dbError })}
        </Text>
      </View>
    )
  } else if (bootReady && drawn) {
    content = <AppTree />
  }

  return (
    <View style={{ flex: 1, backgroundColor: boot.splash }}>
      {content}
      {splash}
    </View>
  )
}

function AppTree() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <I18nProvider>
          <AppProvider>
            <CurrencyProvider>
              <FiltersProvider>
                <PrivacyProvider>
                  <LockProvider>
                    <Root />
                  </LockProvider>
                </PrivacyProvider>
              </FiltersProvider>
            </CurrencyProvider>
          </AppProvider>
        </I18nProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  )
}
