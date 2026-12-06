/**
 * ==============================================================================
 * Proyecto: BA Protege+
 * Componente: Android Native Core — Reporte Inmediato de Bloqueos
 * Archivo: NativeBlockEventReporter.kt
 * Descripción: Reporta eventos de bloqueo (SITIO o APP) inmediatamente al backend
 *              desde dispositivos protegidos (Menor / Adulto) con deduplicación
 *              de 15 segundos entre VPN y Accesibilidad y respaldo offline en
 *              SharedPreferences. En modo Responsable (sin deviceUuid protegido),
 *              encola localmente para drenaje autenticado con JWT.
 * ==============================================================================
 */

package com.baprotege.vpn

import android.content.Context
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ConcurrentHashMap

object NativeBlockEventReporter {
    private const val TAG = "NativeBlockReporter"
    private const val PREFS_NAME = "ba_protege_settings_prefs"
    private const val KEY_RECENT_BLOCK_EVENTS = "key_recent_block_events"
    private const val KEY_PAIRED_DEVICE_UUID = "key_paired_device_uuid"
    private const val KEY_LOTBA_DOMAINS = "key_blocked_domains_lotba"
    private const val TELEMETRY_BLOCKED_URL =
        "https://innova-lab-equipo-21-control-parental-ba-protege.up.railway.app/api/telemetry/events/blocked"
    private const val DEDUPE_WINDOW_MS = 15_000L

    private val recentDispatchMap = ConcurrentHashMap<String, Long>()

    private fun normalizeKey(type: String, target: String): String {
        val cleanTarget = if (type.equals("SITE", ignoreCase = true)) {
            LotbaFilterEngine.normalizeDomain(target)
        } else {
            target.trim().lowercase()
        }
        return "${type.uppercase()}:$cleanTarget"
    }

    private fun isDuplicateWithinWindow(key: String, nowMs: Long): Boolean {
        val prev = recentDispatchMap[key]
        if (prev != null && nowMs - prev < DEDUPE_WINDOW_MS) {
            return true
        }
        recentDispatchMap[key] = nowMs
        if (recentDispatchMap.size > 200) {
            val cutoff = nowMs - DEDUPE_WINDOW_MS * 2
            recentDispatchMap.entries.removeIf { it.value < cutoff }
        }
        return false
    }

    private fun resolveIsLotba(context: Context, type: String, target: String, explicit: Boolean?): Boolean {
        if (explicit != null) return explicit
        if (!type.equals("SITE", ignoreCase = true)) return false
        return try {
            val cleanHost = LotbaFilterEngine.normalizeDomain(target)
            if (cleanHost.isEmpty()) return false
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val lotbaSet = prefs.getStringSet(KEY_LOTBA_DOMAINS, emptySet()) ?: emptySet()
            lotbaSet.any { raw ->
                val d = LotbaFilterEngine.normalizeDomain(raw)
                d.isNotEmpty() && (cleanHost == d || cleanHost.endsWith(".$d"))
            }
        } catch (_: Exception) {
            false
        }
    }

    private fun queueLocally(context: Context, type: String, target: String, isLotba: Boolean, timestamp: Long) {
        try {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val existing = prefs.getString(KEY_RECENT_BLOCK_EVENTS, "[]")
            val array = JSONArray(existing)
            val eventObj = JSONObject().apply {
                put("type", type.uppercase())
                put("target", target)
                put("isLotba", isLotba)
                put("timestamp", timestamp)
            }
            array.put(eventObj)
            while (array.length() > 50) {
                array.remove(0)
            }
            prefs.edit().putString(KEY_RECENT_BLOCK_EVENTS, array.toString()).apply()
        } catch (e: Exception) {
            Log.w(TAG, "No se pudo encolar bloqueo local: ${e.message}")
        }
    }

    /**
     * Registra un evento de bloqueo de sitio o aplicación:
     * - Si existe un deviceUuid protegido real, lo envía en tiempo real al backend
     *   (y solo lo guarda en caché local si falla el envío HTTP).
     * - Si es modo Responsable (autoprotección), lo encola en SharedPreferences para
     *   que React Native lo envíe con JWT a /telemetry/self/blocked.
     */
    fun report(context: Context, type: String, target: String, isLotba: Boolean? = null) {
        val cleanTarget = target.trim()
        if (cleanTarget.isEmpty()) return

        val nowMs = System.currentTimeMillis()
        val dedupeKey = normalizeKey(type, cleanTarget)
        if (isDuplicateWithinWindow(dedupeKey, nowMs)) {
            return
        }

        val appCtx = context.applicationContext
        val resolvedIsLotba = resolveIsLotba(appCtx, type, cleanTarget, isLotba)
        val normalizedType = if (type.equals("APP", ignoreCase = true)) "APP" else "SITE"
        val prefs = appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val deviceUuid = prefs.getString(KEY_PAIRED_DEVICE_UUID, null)?.trim()

        if (deviceUuid.isNullOrEmpty() || deviceUuid == "self" || deviceUuid == "local") {
            queueLocally(appCtx, normalizedType, cleanTarget, resolvedIsLotba, nowMs)
            return
        }

        val sourceListType = when {
            normalizedType == "APP" && resolvedIsLotba -> "LOTBA_APP"
            normalizedType == "APP" -> "CUSTOM_APP"
            resolvedIsLotba -> "LOTBA"
            else -> "CUSTOM"
        }

        Thread({
            var sent = false
            var conn: HttpURLConnection? = null
            try {
                val url = URL(TELEMETRY_BLOCKED_URL)
                conn = (url.openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    connectTimeout = 5000
                    readTimeout = 5000
                    doOutput = true
                    setRequestProperty("Content-Type", "application/json")
                }

                val body = JSONObject().apply {
                    put("deviceUuid", deviceUuid)
                    put("attemptedDomain", cleanTarget)
                    put("sourceListType", sourceListType)
                    put("itemType", normalizedType)
                }.toString()

                conn.outputStream.use { os ->
                    os.write(body.toByteArray(Charsets.UTF_8))
                }

                val code = conn.responseCode
                sent = code in 200..299
                Log.i(TAG, "Bloqueo reportado en tiempo real ($normalizedType:$cleanTarget) -> HTTP $code")
            } catch (e: Exception) {
                Log.w(TAG, "Error reportando bloqueo en tiempo real: ${e.message}")
            } finally {
                conn?.disconnect()
            }

            if (!sent) {
                queueLocally(appCtx, normalizedType, cleanTarget, resolvedIsLotba, nowMs)
            }
        }, "BAProtegeBlockReporter").apply {
            isDaemon = true
            start()
        }
    }
}
