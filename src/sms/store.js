/* Mixx SMS detection settings, on this phone only (AsyncStorage: never in
   SQLite, a sync snapshot or the Drive backup).
   { unlocked, enabled, since, accountId, banks, handled }
   - unlocked: the option is shown in Settings (7 taps on the version)
   - since: epoch ms when it was turned on; older SMS are never offered
   - accountId: the Argo account that is the Mixx wallet
   - banks: bank account label from the SMS → Argo account id, or 'none'
   - handled: Mixx references already saved or ignored (newest last, capped) */
import AsyncStorage from '@react-native-async-storage/async-storage'

const KEY = 'mixx_sms'
const MAX_HANDLED = 1000
const DEFAULTS = { unlocked: false, enabled: false, since: 0, accountId: null, banks: {}, handled: [] }

let cache = null
const listeners = new Set()

export async function getMixxConfig() {
  if (cache) return cache
  try {
    const raw = await AsyncStorage.getItem(KEY)
    cache = { ...DEFAULTS, ...(raw ? JSON.parse(raw) : {}) }
  } catch {
    cache = { ...DEFAULTS }
  }
  return cache
}

export async function updateMixxConfig(patch) {
  const current = await getMixxConfig()
  cache = { ...current, ...(typeof patch === 'function' ? patch(current) : patch) }
  await AsyncStorage.setItem(KEY, JSON.stringify(cache))
  for (const fn of listeners) fn(cache)
  return cache
}

export function subscribeMixxConfig(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function markHandled(ref) {
  if (!ref) return Promise.resolve(cache)
  return updateMixxConfig((c) => ({
    handled: c.handled.includes(ref) ? c.handled : [...c.handled, ref].slice(-MAX_HANDLED),
  }))
}

export function setBankAccount(bank, accountId) {
  return updateMixxConfig((c) => ({ banks: { ...c.banks, [bank]: accountId } }))
}
