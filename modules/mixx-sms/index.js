/* JS side of the local mixx-sms module (Android only). null when the native
   module is not in the build (iOS, web, an old binary), so callers can tell
   "not available" from "no SMS". */
import { requireOptionalNativeModule } from 'expo'

export const MixxSms = requireOptionalNativeModule('MixxSms')
