package com.baprotege

import android.app.Application
import android.content.Context
import com.baprotege.bridge.ProtectionPackage
import com.baprotege.vpn.VpnNotificationManager
import com.baprotege.vpn.VpnWatchdogWorker
import com.reactnativegooglesignin.RNGoogleSigninPackage
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeHost
import com.facebook.react.ReactPackage
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.load
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import com.facebook.react.defaults.DefaultReactNativeHost
import com.facebook.react.soloader.OpenSourceMergedSoMapping
import com.facebook.soloader.SoLoader

class MainApplication : Application(), ReactApplication {

    override val reactNativeHost: ReactNativeHost =
        object : DefaultReactNativeHost(this) {
            override fun getPackages(): List<ReactPackage> =
                PackageList(this).packages.apply {
                    add(ProtectionPackage())
                    if (none { it is RNGoogleSigninPackage }) {
                        add(RNGoogleSigninPackage())
                    }
                }

            override fun getJSMainModuleName(): String = "index"

            override fun getUseDeveloperSupport(): Boolean = BuildConfig.DEBUG

            override val isNewArchEnabled: Boolean = BuildConfig.IS_NEW_ARCHITECTURE_ENABLED
            override val isHermesEnabled: Boolean = BuildConfig.IS_HERMES_ENABLED
        }

    override val reactHost: ReactHost
        get() = getDefaultReactHost(applicationContext, reactNativeHost)

    override fun onCreate() {
        super.onCreate()
        SoLoader.init(this, OpenSourceMergedSoMapping)
        if (BuildConfig.IS_NEW_ARCHITECTURE_ENABLED) {
            load()
        }
        // Garantizar que los canales de notificación (incluido alertas FCM) existan desde el arranque
        try {
            VpnNotificationManager(this).ensureChannelsCreated()
        } catch (_: Exception) {
        }
        // Asegurar programación del watchdog VPN si la protección debe permanecer activa
        try {
            val prefs = getSharedPreferences("ba_protege_settings_prefs", Context.MODE_PRIVATE)
            if (prefs.getBoolean("protection_should_be_enabled", false)) {
                VpnWatchdogWorker.schedule(this)
            }
        } catch (_: Exception) {
        }
    }
}
