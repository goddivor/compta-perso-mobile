/* Drives the Mixx SMS detection from the app root (Root in App.js).
   Reads the pending Mixx SMS when `active` turns true (profile complete,
   app unlocked, no update sheet), on every return to the foreground, when
   the SMS store changes while the app is open, and after a pre-filled form
   closes while detections remain. Never over an open form or onboarding.
   A detection opened then left with Back (or the sheet closed) is skipped
   until the next return to the app; Ignorer drops it for good; the form
   marks it handled once saved (TransactionFormScreen, smsRef param). */
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'
import { useT } from '../i18n'
import { listAccounts, listCategories } from '../db/database'
import { getMixxConfig, markHandled, setBankAccount } from './store'
import { hasSmsPermission, isAvailable, isBankTransfer, onSmsChange, readPending, resolveMixxAccount, toFormParams } from './detect'

const BLOCKING_ROUTES = new Set(['TransactionForm', 'Onboarding'])

export function useMixxDetection({ navRef, active }) {
  const t = useT()
  const [items, setItems] = useState([])
  const [visible, setVisible] = useState(false)
  const [bankStep, setBankStep] = useState(null)
  const [ctx, setCtx] = useState({ config: null, accounts: [], categories: [], mixxAccount: null })
  const skip = useRef(new Set())
  const resumeAfterForm = useRef(false)
  const loading = useRef(false)
  const activeRef = useRef(active)
  activeRef.current = active

  const load = useCallback(async () => {
    if (!activeRef.current || !isAvailable() || loading.current) return
    const route = navRef.isReady() ? navRef.getCurrentRoute()?.name : null
    if (!route || BLOCKING_ROUTES.has(route)) return
    loading.current = true
    try {
      const config = await getMixxConfig()
      if (!config.enabled || !(await hasSmsPermission())) return
      const accounts = listAccounts()
      const mixxId = resolveMixxAccount(config, accounts)
      if (!mixxId) return
      const pending = await readPending(config, skip.current)
      if (!activeRef.current) return
      setCtx({ config, accounts, categories: listCategories(), mixxAccount: accounts.find((a) => String(a.id) === String(mixxId)) })
      setItems(pending)
      setBankStep(null)
      setVisible(pending.length > 0)
    } catch (e) {
      console.warn('mixx detection: read failed', e?.message || e)
    } finally {
      loading.current = false
    }
  }, [navRef])

  useEffect(() => { if (active) load() }, [active, load])

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return
      skip.current.clear()
      load()
    })
    return () => sub.remove()
  }, [load])

  useEffect(() => {
    let timer = null
    const off = onSmsChange(() => {
      clearTimeout(timer)
      timer = setTimeout(load, 800)
    })
    return () => { clearTimeout(timer); off() }
  }, [load])

  // Called by Root on every navigation change
  const onNavChange = useCallback(() => {
    if (!resumeAfterForm.current) return
    const route = navRef.getCurrentRoute()?.name
    if (route && !BLOCKING_ROUTES.has(route)) {
      resumeAfterForm.current = false
      load()
    }
  }, [navRef, load])

  const openForm = useCallback((tx, bankAccountId) => {
    const params = toFormParams(tx, { mixxAccountId: ctx.mixxAccount.id, bankAccountId, categories: ctx.categories, t })
    skip.current.add(tx.ref)
    resumeAfterForm.current = true
    setVisible(false)
    setBankStep(null)
    navRef.navigate('TransactionForm', params)
  }, [ctx, navRef, t])

  const check = useCallback((tx) => {
    if (isBankTransfer(tx) && !tx.bank) return openForm(tx, 'none')
    if (isBankTransfer(tx) && ctx.config?.banks?.[tx.bank] === undefined) return setBankStep(tx)
    return openForm(tx, isBankTransfer(tx) ? ctx.config.banks[tx.bank] : undefined)
  }, [ctx, openForm])

  const pickBank = useCallback(async (choice) => {
    const tx = bankStep
    if (!tx) return
    const config = await setBankAccount(tx.bank, choice)
    setCtx((c) => ({ ...c, config }))
    openForm(tx, choice)
  }, [bankStep, openForm])

  const ignore = useCallback(async (tx) => {
    await markHandled(tx.ref)
    setItems((list) => {
      const next = list.filter((x) => x.ref !== tx.ref)
      if (!next.length) setVisible(false)
      return next
    })
  }, [])

  const ignoreAll = useCallback(async () => {
    for (const tx of items) await markHandled(tx.ref)
    setItems([])
    setVisible(false)
  }, [items])

  // Closing the sheet (scrim or Back) keeps the detections for the next return
  const close = useCallback(() => {
    if (bankStep) return setBankStep(null)
    for (const tx of items) skip.current.add(tx.ref)
    setVisible(false)
  }, [bankStep, items])

  return {
    sheet: { visible, items, bankStep, accounts: ctx.accounts, mixxAccount: ctx.mixxAccount, onCheck: check, onIgnore: ignore, onIgnoreAll: ignoreAll, onPickBank: pickBank, onClose: close },
    onNavChange,
    onReady: load,
  }
}
