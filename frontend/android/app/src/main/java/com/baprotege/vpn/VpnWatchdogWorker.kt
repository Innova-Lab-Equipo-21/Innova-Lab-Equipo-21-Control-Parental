/**
 * ==============================================================================
 * Proyecto: BA Protege+
 * Componente: Android Native Core (Resiliencia, Watchdog VPN y Sync de Reglas)
 * Archivo: VpnWatchdogWorker.kt
 * Descripción: Worker periódico de WorkManager + verificador reutilizable que:
 *              1. Comprueba si la protección VPN debe estar activa y la reinicia
 *                 automáticamente si el servicio fue detenido por el sistema.
 *              2. Sincroniza en segundo plano las reglas efectivas (LOTBA + sitios
 *                 y apps personalizadas) desde el backend para dispositivos protegidos
 *                 incluso cuando la app React Native está cerrada.
 * ==============================================================================
 */

package com.baprotege.vpn

import android.content.Context
import android.content.Intent
import android.net.VpnService
import android.os.Build
import android.util.Log
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import com.baprotege.accessibility.ProtectionAccessibilityService
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

class VpnWatchdogWorker(
    appContext: Context,
    workerParams: WorkerParameters
) : Worker(appContext, workerParams) {

    companion object {
        private const val TAG = "VpnWatchdogWorker"
        const val WORK_NAME = "ba_protege_vpn_watchdog"
        private const val PREFS_NAME = "ba_protege_settings_prefs"
        private const val KEY_PROTECTION_ENABLED = "protection_should_be_enabled"
        private const val KEY_PAIRED_DEVICE_UUID = "key_paired_device_uuid"
        private const val KEY_USER_MODE = "key_user_mode"
        private const val KEY_BLOCKED_DOMAINS_CUSTOM = "key_blocked_domains_custom"
        private const val KEY_BLOCKED_DOMAINS_LOTBA = "key_blocked_domains_lotba"
        private const val KEY_BLOCKED_APPS_JSON = "key_blocked_apps_json"
        private const val DEVICE_BLOCKLIST_BASE_URL =
            "https://innova-lab-equipo-21-control-parental-ba-protege.up.railway.app/api/blocklist/device/"
        private const val RULES_SYNC_INTERVAL_MS = 60_000L

        private val isRulesSyncInFlight = AtomicBoolean(false)
        private val lastRulesSyncAttemptMs = AtomicLong(0L)

        /**
         * Programa el watchdog periódico cada 15 minutos (mínimo permitido por WorkManager)
         * para verificar y restaurar el servicio VPN si fue detenido inesperadamente.
         */
        fun schedule(context: Context) {
            try {
                val request = PeriodicWorkRequestBuilder<VpnWatchdogWorker>(
                    15,
                    TimeUnit.MINUTES
                ).build()

                WorkManager.getInstance(context.applicationContext).enqueueUniquePeriodicWork(
                    WORK_NAME,
                    ExistingPeriodicWorkPolicy.KEEP,
                    request
                )
                Log.i(TAG, "Watchdog periódico de VPN programado ($WORK_NAME)")
            } catch (e: Exception) {
                Log.w(TAG, "No se pudo programar VpnWatchdogWorker: ${e.message}")
            }
        }

        /**
         * Cancela el watchdog periódico cuando la protección VPN es desactivada intencionalmente.
         */
        fun cancel(context: Context) {
            try {
                WorkManager.getInstance(context.applicationContext).cancelUniqueWork(WORK_NAME)
                Log.i(TAG, "Watchdog periódico de VPN cancelado ($WORK_NAME)")
            } catch (e: Exception) {
                Log.w(TAG, "No se pudo cancelar VpnWatchdogWorker: ${e.message}")
            }
        }

        /**
         * Verifica si la protección debe estar activa, si el permiso VPN sigue vigente
         * y si el servicio está detenido; en ese caso intenta relanzar ProtectionVpnService.
         *
         * @return true si el servicio ya está corriendo o se solicitó su reinicio exitosamente.
         */
        fun ensureVpnRunningIfExpected(context: Context, source: String): Boolean {
            val appCtx = context.applicationContext
            val prefs = appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val shouldBeActive = prefs.getBoolean(KEY_PROTECTION_ENABLED, false)
            if (!shouldBeActive) {
                return false
            }

            if (ProtectionVpnService.isProtectionActive()) {
                return true
            }

            // Solo intentar reiniciar si el consentimiento VPN del sistema sigue vigente
            val prepareIntent = try {
                VpnService.prepare(appCtx)
            } catch (e: Exception) {
                Log.w(TAG, "[$source] Error al consultar VpnService.prepare: ${e.message}")
                return false
            }

            if (prepareIntent != null) {
                Log.w(TAG, "[$source] Permiso VPN revocado en el sistema; no es posible reiniciar automáticamente")
                return false
            }

            return try {
                Log.i(TAG, "[$source] VPN detenida inesperadamente; reiniciando ProtectionVpnService...")
                val vpnIntent = Intent(appCtx, ProtectionVpnService::class.java).apply {
                    action = ProtectionVpnService.ACTION_START
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    appCtx.startForegroundService(vpnIntent)
                } else {
                    appCtx.startService(vpnIntent)
                }
                true
            } catch (e: Exception) {
                // En Android 12+ puede lanzarse ForegroundServiceStartNotAllowedException en segundo plano
                Log.w(TAG, "[$source] No se pudo reiniciar ProtectionVpnService en segundo plano: ${e.message}")
                false
            }
        }

        /**
         * Sincroniza en segundo plano las reglas efectivas (LOTBA + sitios y apps personalizadas)
         * para dispositivos protegidos (CHILD/ADULT), garantizando que los cambios hechos por el
         * responsable lleguen al dispositivo protegido aun con la app BA Protege+ en segundo plano.
         */
        fun syncProtectedDeviceRulesIfDue(context: Context, source: String, force: Boolean = false) {
            val appCtx = context.applicationContext
            val prefs = appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val userMode = prefs.getString(KEY_USER_MODE, "PARENT")?.uppercase()?.trim() ?: "PARENT"
            val deviceUuid = prefs.getString(KEY_PAIRED_DEVICE_UUID, null)?.trim()

            if (userMode == "PARENT" ||
                deviceUuid.isNullOrEmpty() ||
                deviceUuid == "self" ||
                deviceUuid == "local"
            ) {
                return
            }

            val now = System.currentTimeMillis()
            val last = lastRulesSyncAttemptMs.get()
            if (!force && now - last < RULES_SYNC_INTERVAL_MS) {
                return
            }
            if (!isRulesSyncInFlight.compareAndSet(false, true)) {
                return
            }
            lastRulesSyncAttemptMs.set(now)

            Thread({
                var conn: HttpURLConnection? = null
                try {
                    val encodedUuid = URLEncoder.encode(deviceUuid, "UTF-8")
                    val url = URL("$DEVICE_BLOCKLIST_BASE_URL$encodedUuid")
                    conn = (url.openConnection() as HttpURLConnection).apply {
                        requestMethod = "GET"
                        connectTimeout = 5000
                        readTimeout = 7000
                        setRequestProperty("Accept", "application/json")
                    }

                    val code = conn.responseCode
                    if (code !in 200..299) {
                        Log.w(TAG, "[$source] Sync de reglas respondió HTTP $code")
                        return@Thread
                    }

                    val body = conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                    val root = JSONObject(body)
                    val data = root.optJSONObject("data") ?: return@Thread

                    val lotbaList = mutableListOf<String>()
                    val lotbaJson = JSONArray()
                    val rawLotba = data.optJSONArray("lotbaDomains")
                    if (rawLotba != null) {
                        for (i in 0 until rawLotba.length()) {
                            val normalized = LotbaFilterEngine.normalizeDomain(rawLotba.optString(i))
                            if (normalized.isNotEmpty() && !LotbaFilterEngine.isSafePlatformDomain(normalized)) {
                                lotbaList.add(normalized)
                                lotbaJson.put(normalized)
                            }
                        }
                    }

                    val customList = mutableListOf<String>()
                    val customJson = JSONArray()
                    val rawCustom = data.optJSONArray("customDomains")
                    if (rawCustom != null) {
                        for (i in 0 until rawCustom.length()) {
                            val obj = rawCustom.optJSONObject(i) ?: continue
                            if (obj.optBoolean("isActive", true) == false) continue
                            val normalized = LotbaFilterEngine.normalizeDomain(obj.optString("domain"))
                            if (normalized.isNotEmpty() && !LotbaFilterEngine.isSafePlatformDomain(normalized)) {
                                customList.add(normalized)
                                customJson.put(normalized)
                            }
                        }
                    }

                    val appsJson = JSONArray()
                    val rawApps = data.optJSONArray("customApps")
                    if (rawApps != null) {
                        for (i in 0 until rawApps.length()) {
                            val obj = rawApps.optJSONObject(i) ?: continue
                            if (obj.optBoolean("isActive", true) == false) continue
                            val appObj = JSONObject().apply {
                                put("appName", obj.optString("appName", ""))
                                put("packageName", obj.optString("packageName", ""))
                                val limit = obj.optInt("dailyLimitMinutes", 0)
                                if (limit > 0) {
                                    put("dailyLimitMinutes", limit)
                                }
                            }
                            appsJson.put(appObj)
                        }
                    }

                    val allDomains = (customList + lotbaList).distinct()
                    val version = data.optInt("version", 1).coerceAtLeast(1)
                    LotbaFilterEngine.getInstance(appCtx).updateBlocklist(version, allDomains)

                    prefs.edit()
                        .putString(KEY_BLOCKED_DOMAINS_CUSTOM, customJson.toString())
                        .putString(KEY_BLOCKED_DOMAINS_LOTBA, lotbaJson.toString())
                        .putString(KEY_BLOCKED_APPS_JSON, appsJson.toString())
                        .apply()

                    ProtectionAccessibilityService.reloadRules(appCtx)
                    Log.i(
                        TAG,
                        "[$source] Reglas sincronizadas en segundo plano: ${customList.size} custom, ${lotbaList.size} LOTBA, ${appsJson.length()} apps"
                    )
                } catch (e: Exception) {
                    Log.w(TAG, "[$source] Error sincronizando reglas en segundo plano: ${e.message}")
                } finally {
                    conn?.disconnect()
                    isRulesSyncInFlight.set(false)
                }
            }, "BAProtegeNativeRulesSync").apply {
                isDaemon = true
                start()
            }
        }
    }

    override fun doWork(): Result {
        ensureVpnRunningIfExpected(applicationContext, "WorkManagerWatchdog")
        syncProtectedDeviceRulesIfDue(applicationContext, "WorkManagerWatchdog", force = true)
        return Result.success()
    }
}
