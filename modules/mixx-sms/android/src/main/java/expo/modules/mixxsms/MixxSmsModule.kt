// Reads Mixx by Yas SMS from the inbox for the hidden Mixx detection option.
// Only senders containing "mixx" are queried (SQLite LIKE is case-insensitive
// for ASCII), so no other message is ever read. Needs READ_SMS, requested by
// the JS side when the option is turned on; without it the calls reject.
// onSmsChange fires while JS listens (app open) when the SMS store changes.
package expo.modules.mixxsms

import android.database.ContentObserver
import android.os.Handler
import android.os.Looper
import android.provider.Telephony
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class MixxSmsModule : Module() {
  private var observer: ContentObserver? = null

  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("MixxSms")

    Events("onSmsChange")

    // Mixx SMS received strictly after sinceMs (epoch ms), oldest first
    AsyncFunction("readSince") { sinceMs: Double, limit: Int ->
      val out = mutableListOf<Map<String, Any?>>()
      val projection = arrayOf(Telephony.Sms._ID, Telephony.Sms.ADDRESS, Telephony.Sms.DATE, Telephony.Sms.BODY)
      val selection = "${Telephony.Sms.DATE} > ? AND ${Telephony.Sms.ADDRESS} LIKE ?"
      val args = arrayOf(sinceMs.toLong().toString(), "%mixx%")
      context.contentResolver.query(
        Telephony.Sms.Inbox.CONTENT_URI, projection, selection, args, "${Telephony.Sms.DATE} ASC"
      )?.use { c ->
        val iId = c.getColumnIndexOrThrow(Telephony.Sms._ID)
        val iAddress = c.getColumnIndexOrThrow(Telephony.Sms.ADDRESS)
        val iDate = c.getColumnIndexOrThrow(Telephony.Sms.DATE)
        val iBody = c.getColumnIndexOrThrow(Telephony.Sms.BODY)
        while (c.moveToNext() && out.size < limit) {
          out.add(
            mapOf(
              "id" to c.getLong(iId).toString(),
              "address" to c.getString(iAddress),
              "date" to c.getLong(iDate).toDouble(),
              "body" to c.getString(iBody)
            )
          )
        }
      }
      out
    }

    OnStartObserving("onSmsChange") {
      if (observer != null) return@OnStartObserving
      val o = object : ContentObserver(Handler(Looper.getMainLooper())) {
        override fun onChange(selfChange: Boolean) {
          sendEvent("onSmsChange")
        }
      }
      context.contentResolver.registerContentObserver(Telephony.Sms.CONTENT_URI, true, o)
      observer = o
    }

    OnStopObserving("onSmsChange") {
      observer?.let { context.contentResolver.unregisterContentObserver(it) }
      observer = null
    }

    OnDestroy {
      observer?.let { appContext.reactContext?.contentResolver?.unregisterContentObserver(it) }
      observer = null
    }
  }
}
