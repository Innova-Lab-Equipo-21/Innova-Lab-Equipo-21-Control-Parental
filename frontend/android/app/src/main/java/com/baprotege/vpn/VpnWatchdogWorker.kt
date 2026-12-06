/**
 * ==============================================================================
 * Proyecto: BA Protege+
 * Componente: Android Native Core (Resiliencia & Watchdog VPN)
 * Archivo: VpnWatchdogWorker.kt
 * Descripción: Worker periódico de WorkManager + verificador reutilizable que
 *              comprueba si la protección VPN debe estar activa y la reinicia
 *              automáticamente si el servicio fue detenido por el sistema.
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
import java.util.concurrent.TimeUnit

class VpnWatchdogWorker(
    appContext: Context,
    workerParams: WorkerParameters
) : Worker(appContext, workerParams) {

    companion object {
        private const val TAG = "VpnWatchdogWorker"
        const val WORK_NAME = "ba_protege_vpn_watchdog"
        private const val PREFS_NAME = "ba_protege_settings_prefs"
        private const val KEY_PROTECTION_ENABLED = "protection_should_be_enabled"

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
    }

    override fun doWork(): Result {
        ensureVpnRunningIfExpected(applicationContext, "WorkManagerWatchdog")
        return Result.success()
    }
}
