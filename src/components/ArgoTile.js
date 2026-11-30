/* The Argo app icon drawn in SVG: the yellow mark on the splash-colour tile,
   with the launcher icon's corner ratio (design-reference/brand/logo.svg).
   Used where the app shows its own identity (About, the lock screen). */
import { View } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { palettes } from '../theme/tokens'
import { LOGO_VIEWBOX, LOGO_D } from '../brand/logoPaths'

const CORNER_RATIO = 282 / 1080

export function ArgoTile({ size = 64 }) {
  const { splash, primary } = palettes.light
  return (
    <View accessible={false} style={{ width: size, height: size, borderRadius: size * CORNER_RATIO, backgroundColor: splash, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} viewBox={LOGO_VIEWBOX}>
        <Path d={LOGO_D} fill={primary} fillRule="evenodd" />
      </Svg>
    </View>
  )
}
