/* Argo launch animation, shown above everything from the first JS frame.
   The native splash is a plain `splash` colour (no icon); this overlay keeps
   that colour, then two pens draw the logo in the brand yellow, following the
   owner's sketch (design-reference/brand/logo-animation.html is the reference):
   pen 1 starts at the left end of the upper bar, pen 2 at the right end of the
   lower bar, both at once; pen 2 is faster and draws the last new part, so the
   logo is complete when it lands.
   Sequence: wait for `start` (fonts + database) → draw → `onDrawn` (the parent
   mounts the app underneath, its heavy first render falls in the hold, when
   nothing moves) → hold → exit → `onDone` (the parent unmounts this overlay).
   Exit: the logo lifts and fades; in the light theme a circle of the app
   background opens from the logo's centre, in the dark theme the background
   already matches. Pens are JS-driven (SVG props); scale, opacity and the
   circle run on the native driver. Reduce motion: the logo appears whole. */
import { useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, Animated, Easing, StyleSheet, useColorScheme, useWindowDimensions } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import Svg, { ClipPath, Defs, G, Path } from 'react-native-svg'

import { palettes, loadThemeMode } from '../theme/tokens'
import { t } from '../i18n'
import { LOGO_VIEWBOX, LOGO_D, PEN_1_D, PEN_2_D, PEN_1_LENGTH, PEN_2_LENGTH, PEN_WIDTH } from '../brand/logoPaths'

const AnimatedPath = Animated.createAnimatedComponent(Path)

// Timeline (ms), as in the approved prototype
const T = {
  draw1: 1100,  // pen 1
  draw2: 800,   // pen 2, same start, faster: the logo is complete when it ends
  settle: 180,  // the push-in ends this long after pen 2
  hold: 380,    // finished logo on screen
  lift: 220,    // logo lifts and fades
  open: 360,    // light theme: the circle reaches the screen corners
  reveal: 160,  // the overlay fades out on the app
}
const EASE_DRAW = Easing.bezier(0.4, 0, 0.2, 1)
const EASE_OUT = Easing.bezier(0.2, 0, 0, 1)
const EASE_IN = Easing.bezier(0.4, 0, 1, 1)

const { splash, primary } = palettes.light

export function LaunchSplash({ start, onDrawn, onDone }) {
  const { width, height } = useWindowDimensions()
  const system = useColorScheme() || 'light'
  const [mode, setMode] = useState(null)
  useEffect(() => { loadThemeMode().then((v) => setMode(v || 'system')) }, [])
  const isDark = (mode === 'system' || !mode ? system : mode) === 'dark'
  const appBg = isDark ? palettes.dark.bg : palettes.light.bg

  const pen1 = useRef(new Animated.Value(0)).current
  const pen2 = useRef(new Animated.Value(0)).current
  const push = useRef(new Animated.Value(0)).current
  const lift = useRef(new Animated.Value(0)).current
  const circle = useRef(new Animated.Value(0)).current
  const fade = useRef(new Animated.Value(1)).current
  const callbacks = useRef({ onDrawn, onDone })
  callbacks.current = { onDrawn, onDone }

  useEffect(() => {
    if (!start || !mode) return undefined
    let alive = true
    const timing = (value, toValue, duration, easing, useNativeDriver) =>
      Animated.timing(value, { toValue, duration, easing, useNativeDriver })

    const exit = () => {
      const steps = [timing(lift, 1, T.lift, EASE_IN, true)]
      if (!isDark) steps.push(Animated.sequence([Animated.delay(60), timing(circle, 1, T.open, EASE_DRAW, true)]))
      Animated.sequence([
        Animated.parallel(steps),
        timing(fade, 0, T.reveal, EASE_OUT, true),
      ]).start(() => { if (alive) callbacks.current.onDone() })
    }
    const drawn = () => {
      if (!alive) return
      callbacks.current.onDrawn()
      Animated.delay(T.hold).start(() => { if (alive) exit() })
    }

    AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then((reduced) => {
      if (!alive) return
      if (reduced) {
        pen1.setValue(1)
        pen2.setValue(1)
        push.setValue(1)
        drawn()
        return
      }
      timing(pen1, 1, T.draw1, EASE_DRAW, false).start()
      timing(push, 1, T.draw2 + T.settle, EASE_OUT, true).start()
      Animated.sequence([timing(pen2, 1, T.draw2, EASE_DRAW, false), Animated.delay(T.settle)])
        .start(({ finished }) => { if (finished) drawn() })
    })
    return () => { alive = false }
  }, [start, mode, isDark, pen1, pen2, push, lift, circle, fade])

  const size = Math.min(width * 0.43, 200)
  const scale = Animated.multiply(
    push.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }),
    lift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] }),
  )
  const diameter = Math.hypot(width, height)

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, styles.root, { backgroundColor: splash, opacity: fade }]}
      accessible
      accessibilityLabel={t('settings.appName')}
    >
      <StatusBar style="light" />
      <Animated.View style={{ width: size, height: size, opacity: Animated.subtract(1, lift), transform: [{ scale }] }}>
        <Svg width={size} height={size} viewBox={LOGO_VIEWBOX}>
          <Defs>
            <ClipPath id="argo-logo">
              <Path d={LOGO_D} clipRule="evenodd" />
            </ClipPath>
          </Defs>
          <G clipPath="url(#argo-logo)" fill="none" stroke={primary} strokeWidth={PEN_WIDTH} strokeLinejoin="miter" strokeMiterlimit={4} strokeLinecap="butt">
            <AnimatedPath
              d={PEN_1_D}
              strokeDasharray={[PEN_1_LENGTH, PEN_1_LENGTH]}
              strokeDashoffset={pen1.interpolate({ inputRange: [0, 1], outputRange: [PEN_1_LENGTH, 0] })}
            />
            <AnimatedPath
              d={PEN_2_D}
              strokeDasharray={[PEN_2_LENGTH, PEN_2_LENGTH]}
              strokeDashoffset={pen2.interpolate({ inputRange: [0, 1], outputRange: [PEN_2_LENGTH, 0] })}
            />
          </G>
        </Svg>
      </Animated.View>
      {!isDark && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.circle,
            {
              width: diameter,
              height: diameter,
              borderRadius: diameter / 2,
              left: (width - diameter) / 2,
              top: (height - diameter) / 2,
              backgroundColor: appBg,
              transform: [{ scale: circle }],
            },
          ]}
        />
      )}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', justifyContent: 'center', zIndex: 10, elevation: 10 },
  circle: { position: 'absolute' },
})
