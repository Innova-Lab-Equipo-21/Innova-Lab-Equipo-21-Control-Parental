/**
 * ==============================================================================
 * Proyecto: BA Protege+
 * Componente: Android Native Core (Servicio de Accesibilidad)
 * Archivo: ProtectionAccessibilityService.kt
 * Descripción: Implementación de AccessibilityService para:
 *              1. Bloqueo de aplicaciones restringidas (ej. WhatsApp).
 *              2. Bloqueo de sitios web en navegadores (Chrome, Edge, Firefox, etc.)
 *                 según la lista LOTBA y reglas personalizadas.
 *              3. Protección antidesinstalación y cierre forzado de BA Protege+.
 * ==============================================================================
 */

package com.baprotege.accessibility

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.AccessibilityServiceInfo
import android.app.usage.UsageStatsManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.text.TextUtils
import android.util.Log
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityManager
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.Toast
import com.baprotege.vpn.LotbaFilterEngine
import com.baprotege.vpn.VpnWatchdogWorker
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicBoolean

data class BlockedAppRule(
    val appName: String,
    val packageName: String,
    val dailyLimitMinutes: Int? = null,
    val webDomains: Set<String> = emptySet()
)

data class BlockedDomainMatch(
    val domain: String,
    val appDisplayName: String,
    val isLotba: Boolean
)

class ProtectionAccessibilityService : AccessibilityService() {

    companion object {
        private const val TAG = "ProtectionA11yService"
        private const val PREFS_NAME = "ba_protege_settings_prefs"
        private const val KEY_ANTI_UNINSTALL = "anti_uninstall_enabled"
        private const val KEY_BLOCKED_APPS = "key_blocked_apps_json"
        private const val KEY_BLOCKED_DOMAINS = "key_blocked_domains_custom"
        private const val KEY_LOTBA_DOMAINS = "key_blocked_domains_lotba"
        private const val KEY_RECENT_BLOCK_EVENTS = "key_recent_block_events"
        private const val KEY_RECENT_SECURITY_EVENTS = "key_recent_security_events"
        private const val KEY_USER_MODE = "key_user_mode"
        private const val KEY_VPN_SETTINGS_GRACE_UNTIL = "key_vpn_settings_grace_until"
        private const val VPN_WATCHDOG_INTERVAL_MS = 30_000L

        private val isRunning = AtomicBoolean(false)
        private val blockedAppPackages = ConcurrentHashMap.newKeySet<String>()
        private val blockedAppNames = ConcurrentHashMap.newKeySet<String>()
        private val appPackageToNameMap = ConcurrentHashMap<String, String>()
        private val customBlockedDomains = ConcurrentHashMap.newKeySet<String>()
        private val lotbaBlockedDomains = ConcurrentHashMap.newKeySet<String>()
        private val blockedAppRules = CopyOnWriteArrayList<BlockedAppRule>()

        private val APP_DEFAULT_DOMAINS = mapOf(
            "youtube" to listOf("youtube.com", "m.youtube.com", "youtu.be", "music.youtube.com", "kids.youtube.com"),
            "whatsapp" to listOf("whatsapp.com", "web.whatsapp.com"),
            "tiktok" to listOf("tiktok.com", "m.tiktok.com"),
            "instagram" to listOf("instagram.com"),
            "facebook" to listOf("facebook.com", "m.facebook.com", "fb.com", "messenger.com"),
            "twitter" to listOf("twitter.com", "x.com", "mobile.twitter.com"),
            "x" to listOf("x.com", "twitter.com"),
            "twitch" to listOf("twitch.tv", "m.twitch.tv"),
            "netflix" to listOf("netflix.com"),
            "spotify" to listOf("spotify.com", "open.spotify.com"),
            "reddit" to listOf("reddit.com", "m.reddit.com"),
            "discord" to listOf("discord.com", "discord.gg"),
            "telegram" to listOf("telegram.org", "web.telegram.org", "t.me"),
            "roblox" to listOf("roblox.com"),
            "pinterest" to listOf("pinterest.com"),
            "snapchat" to listOf("snapchat.com"),
            "bet365" to listOf("bet365.bet.ar", "bet365.com"),
            "betsson" to listOf("betsson.bet.ar", "betsson.com"),
            "1xbet" to listOf("1xbet.com"),
            "codere" to listOf("codere.bet.ar", "codere.com"),
            "jugadon" to listOf("jugadon.bet.ar"),
            "bplay" to listOf("bplay.bet.ar"),
            "casinobuenosaires" to listOf("casinobuenosairesonline.bet.ar")
        )

        private val APP_KNOWN_PACKAGES = mapOf(
            "youtube" to listOf("com.google.android.youtube", "com.google.android.apps.youtube.music", "com.google.android.apps.youtube.kids"),
            "whatsapp" to listOf("com.whatsapp", "com.whatsapp.w4b"),
            "tiktok" to listOf("com.zhiliaoapp.musically", "com.ss.android.ugc.trill"),
            "instagram" to listOf("com.instagram.android"),
            "facebook" to listOf("com.facebook.katana", "com.facebook.lite", "com.facebook.orca"),
            "twitter" to listOf("com.twitter.android"),
            "x" to listOf("com.twitter.android"),
            "twitch" to listOf("tv.twitch.android.app"),
            "netflix" to listOf("com.netflix.mediaclient"),
            "spotify" to listOf("com.spotify.music"),
            "reddit" to listOf("com.reddit.frontpage"),
            "discord" to listOf("com.discord"),
            "telegram" to listOf("org.telegram.messenger", "org.telegram.messenger.web"),
            "roblox" to listOf("com.roblox.client"),
            "pinterest" to listOf("com.pinterest"),
            "snapchat" to listOf("com.snapchat.android"),
            "bet365" to listOf("com.bet365wrapper.bet365_application", "com.bet365.bet365gamesapp.play", "com.bet365.authenticator", "com.bet365"),
            "betsson" to listOf("com.betsson.android", "net.pronosticosbetsson.twa", "com.betsson"),
            "1xbet" to listOf("org.xbet", "com.xbet"),
            "codere" to listOf("ar.codere.club", "spain.codere.apuestas", "com.codere"),
            "jugadon" to listOf("ar.bet.jugadon"),
            "bplay" to listOf("com.bplayliga.app", "ar.bet.bplay"),
            "casinobuenosaires" to listOf("ar.bet.casinobuenosaires")
        )

        private val APP_DISPLAY_NAMES = mapOf(
            "youtube" to "YouTube",
            "whatsapp" to "WhatsApp",
            "tiktok" to "TikTok",
            "instagram" to "Instagram",
            "facebook" to "Facebook",
            "twitter" to "X (Twitter)",
            "x" to "X (Twitter)",
            "twitch" to "Twitch",
            "netflix" to "Netflix",
            "spotify" to "Spotify",
            "reddit" to "Reddit",
            "discord" to "Discord",
            "telegram" to "Telegram",
            "roblox" to "Roblox",
            "pinterest" to "Pinterest",
            "snapchat" to "Snapchat",
            "bet365" to "Bet365",
            "betsson" to "Betsson",
            "1xbet" to "1xBet",
            "codere" to "Codere",
            "jugadon" to "Jugadon",
            "bplay" to "bplay",
            "casinobuenosaires" to "Casino Buenos Aires"
        )

        fun isServiceActive(): Boolean = isRunning.get()

        /**
         * Consulta en SharedPreferences si la protección antidesinstalación está habilitada.
         */
        fun isAntiUninstallEnabled(context: Context): Boolean {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            return prefs.getBoolean(KEY_ANTI_UNINSTALL, true)
        }

        /**
         * Actualiza en SharedPreferences el estado de la protección antidesinstalación.
         */
        fun setAntiUninstallEnabled(context: Context, enabled: Boolean) {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            prefs.edit().putBoolean(KEY_ANTI_UNINSTALL, enabled).apply()
        }

        /**
         * Recarga tanto las aplicaciones bloqueadas como los dominios personalizados desde SharedPreferences.
         */
        fun reloadRules(context: Context) {
            reloadBlockedApps(context)
            reloadBlockedDomains(context)
        }

        fun reloadBlockedApps(context: Context) {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val jsonStr = prefs.getString(KEY_BLOCKED_APPS, null)
            blockedAppPackages.clear()
            blockedAppNames.clear()
            appPackageToNameMap.clear()
            blockedAppRules.clear()

            if (!jsonStr.isNullOrBlank()) {
                try {
                    val array = JSONArray(jsonStr)
                    for (i in 0 until array.length()) {
                        val item = array.get(i)
                        if (item is JSONObject) {
                            val pkg = item.optString("packageName").lowercase().trim()
                            val name = item.optString("appName").trim()
                            val limit = if (item.has("dailyLimitMinutes") && !item.isNull("dailyLimitMinutes")) {
                                item.getInt("dailyLimitMinutes")
                            } else null

                            val domainsSet = mutableSetOf<String>()
                            if (item.has("webDomains")) {
                                val wArr = item.optJSONArray("webDomains")
                                if (wArr != null) {
                                    for (j in 0 until wArr.length()) {
                                        val d = wArr.optString(j).lowercase().trim()
                                        if (d.isNotEmpty()) domainsSet.add(d)
                                    }
                                }
                            }

                            // Si no vinieron dominios en el JSON, resolver de APP_DEFAULT_DOMAINS
                            if (domainsSet.isEmpty()) {
                                val searchKey = (name.ifEmpty { pkg }).lowercase()
                                for ((key, doms) in APP_DEFAULT_DOMAINS) {
                                    if (searchKey.contains(key) || pkg.contains(key)) {
                                        domainsSet.addAll(doms)
                                    }
                                }
                                if (searchKey.contains(".") && !searchKey.contains(" ")) {
                                    domainsSet.add(searchKey)
                                }
                            }

                            if (pkg.isNotEmpty()) {
                                blockedAppPackages.add(pkg)
                                if (name.isNotEmpty()) {
                                    appPackageToNameMap[pkg] = name
                                }
                            }
                            if (name.isNotEmpty()) {
                                blockedAppNames.add(name.lowercase())
                            }

                            val resolvedName = name.ifEmpty {
                                if (pkg.isNotEmpty()) pkg else "Aplicación"
                            }
                            blockedAppRules.add(
                                BlockedAppRule(
                                    appName = resolvedName,
                                    packageName = pkg,
                                    dailyLimitMinutes = limit,
                                    webDomains = domainsSet
                                )
                            )
                        } else if (item is String) {
                            val str = item.lowercase().trim()
                            if (str.contains(".")) {
                                blockedAppPackages.add(str)
                            } else {
                                blockedAppNames.add(str)
                            }
                            val domainsSet = mutableSetOf<String>()
                            for ((key, doms) in APP_DEFAULT_DOMAINS) {
                                if (str.contains(key)) {
                                    domainsSet.addAll(doms)
                                }
                            }
                            blockedAppRules.add(
                                BlockedAppRule(
                                    appName = str.replaceFirstChar { it.uppercase() },
                                    packageName = if (str.contains(".")) str else "",
                                    dailyLimitMinutes = null,
                                    webDomains = domainsSet
                                )
                            )
                        }
                    }
                } catch (e: Exception) {
                }
            }
        }

        fun getTodayUsageMinutes(context: Context, rule: BlockedAppRule): Long {
            var usageMs = 0L

            // 1. Consultar UsageStatsManager si hay permiso
            if (rule.packageName.isNotBlank()) {
                try {
                    val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager
                    if (usm != null) {
                        val cal = Calendar.getInstance().apply {
                            set(Calendar.HOUR_OF_DAY, 0)
                            set(Calendar.MINUTE, 0)
                            set(Calendar.SECOND, 0)
                            set(Calendar.MILLISECOND, 0)
                        }
                        val startOfDay = cal.timeInMillis
                        val now = System.currentTimeMillis()
                        val stats = usm.queryUsageStats(UsageStatsManager.INTERVAL_DAILY, startOfDay, now)
                        if (!stats.isNullOrEmpty()) {
                            for (us in stats) {
                                if (us.packageName.equals(rule.packageName, ignoreCase = true)) {
                                    usageMs += us.totalTimeInForeground
                                }
                            }
                        }
                    }
                } catch (e: Exception) {
                }
            }

            // 2. Consultar tiempo local acumulado en SharedPreferences
            try {
                val todayKey = SimpleDateFormat("yyyyMMdd", Locale.US).format(Date())
                val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                val trackedAppMs = prefs.getLong("tracked_time_${todayKey}_${rule.appName.lowercase()}", 0L)
                usageMs = maxOf(usageMs, trackedAppMs)

                for (domain in rule.webDomains) {
                    val trackedWebMs = prefs.getLong("tracked_web_${todayKey}_$domain", 0L)
                    usageMs += trackedWebMs
                }
            } catch (_: Exception) {}

            return usageMs / (1000 * 60)
        }

        fun isRuleLimitExceeded(context: Context, rule: BlockedAppRule): Boolean {
            val limit = rule.dailyLimitMinutes
            // Bloqueo total (sin límite especificado o 0 minutos) -> siempre bloqueado
            if (limit == null || limit <= 0) {
                return true
            }
            val usedMinutes = getTodayUsageMinutes(context, rule)
            return usedMinutes >= limit
        }

        fun findMatchingAppRule(cleanPkg: String): BlockedAppRule? {
            // 1. Coincidencia directa por paquete
            for (rule in blockedAppRules) {
                if (rule.packageName.isNotBlank() && (cleanPkg == rule.packageName || cleanPkg.startsWith("${rule.packageName}."))) {
                    return rule
                }
            }

            // 2. Coincidencia por nombres de aplicaciones y servicios
            for (rule in blockedAppRules) {
                val name = rule.appName.lowercase()
                if (name == "whatsapp" && (cleanPkg == "com.whatsapp" || cleanPkg == "com.whatsapp.w4b")) return rule
                if (name == "tiktok" && (cleanPkg.contains("musically") || cleanPkg.contains("trill"))) return rule
                if (name == "instagram" && cleanPkg.contains("instagram")) return rule
                if (name == "facebook" && (cleanPkg.contains("katana") || cleanPkg.contains("facebook.lite") || cleanPkg.contains("orca"))) return rule
                if (name == "youtube" && (cleanPkg == "com.google.android.youtube" || cleanPkg.contains("youtube"))) return rule
                if (name.length >= 3 && cleanPkg.contains(name)) return rule
            }

            return null
        }

        fun findAppRuleForDomain(host: String): BlockedAppRule? {
            val cleanHost = host.lowercase().trim()
            for (rule in blockedAppRules) {
                for (dom in rule.webDomains) {
                    val cleanDom = dom.lowercase().trim()
                    if (cleanDom.isNotEmpty()) {
                        if (cleanHost == cleanDom || cleanHost.endsWith(".$cleanDom")) {
                            return rule
                        }
                    }
                }
            }
            return null
        }

        private val PROTECTED_PLATFORM_ROOTS = setOf(
            "google", "android", "samsung", "apple", "microsoft", "xiaomi", "motorola",
            "huawei", "mozilla", "chrome", "opera", "brave", "firefox", "system",
            "settings", "launcher", "browser", "search", "play", "store", "inputmethod",
            "keyboard", "latin", "apps", "mobile", "online", "live", "game", "games",
            "club", "cash", "gold", "star", "king", "plus", "world", "home", "mail",
            "chat", "news", "shop", "free", "real", "best", "super", "mega", "prime",
            "royal", "city", "time", "line", "link", "open", "view", "fast", "safe",
            "cool", "good", "auto", "data", "info", "site", "web", "net", "org", "com",
            "bet", "arg", "lat"
        )

        private val COMPOUND_SECOND_LEVEL_TLDS = setOf(
            "com", "bet", "org", "net", "gov", "gob", "edu", "co", "ac", "mil"
        )

        private fun extractBrandRootFromDomain(domain: String): String {
            val clean = LotbaFilterEngine.normalizeDomain(domain)
            if (clean.isEmpty()) return ""
            val parts = clean.split(".").filter { it.isNotEmpty() }
            if (parts.size < 2) return ""
            val candidate = if (parts.size >= 3 && parts.last().length == 2 && COMPOUND_SECOND_LEVEL_TLDS.contains(parts[parts.size - 2])) {
                parts[parts.size - 3]
            } else {
                parts[parts.size - 2]
            }
            return candidate.lowercase()
        }

        /**
         * Lógica de reciprocidad: Evalúa si un paquete de aplicación en ejecución corresponde
         * a un sitio web bloqueado por el usuario (en lista personalizada) o por LOTBA oficial.
         * Si el sitio web está bloqueado, la app nativa correspondiente también queda bloqueada.
         */
        fun findBlockedDomainForApp(cleanPkg: String): BlockedDomainMatch? {
            // 1. Coincidencia de la app contra aplicaciones conocidas con dominios web
            for ((key, pkgs) in APP_KNOWN_PACKAGES) {
                val matchesPackage = pkgs.any {
                    val pkgLower = it.lowercase()
                    cleanPkg == pkgLower || cleanPkg.startsWith("$pkgLower.")
                }
                val matchesKey = (key.length >= 4 && cleanPkg.split(".").any { it == key })
                if (matchesPackage || matchesKey) {
                    val defaultDomains = APP_DEFAULT_DOMAINS[key] ?: emptyList()
                    val displayName = APP_DISPLAY_NAMES[key] ?: key.replaceFirstChar { it.uppercase() }

                    // A. Verificar si algún dominio web de la app está en la lista personalizada del usuario
                    for (dom in defaultDomains) {
                        if (isCustomDomainBlocked(dom)) {
                            return BlockedDomainMatch(dom, displayName, isLotba = false)
                        }
                    }

                    // B. Verificar si algún dominio web de la app está en la lista oficial de LOTBA
                    for (dom in defaultDomains) {
                        if (isLotbaDomainBlocked(dom)) {
                            return BlockedDomainMatch(dom, displayName, isLotba = true)
                        }
                    }
                }
            }

            val pkgSegments = cleanPkg.split(".").filter { it.isNotEmpty() }.toSet()

            // 2. Coincidencia directa o por segmento exacto de raíz de dominio con lista personalizada
            for (blocked in customBlockedDomains) {
                val cleanBlocked = LotbaFilterEngine.normalizeDomain(blocked)
                if (cleanBlocked.isEmpty() || LotbaFilterEngine.isSafePlatformDomain(cleanBlocked)) continue

                // Paquete idéntico al dominio bloqueado (ej. dominio com.ejemplo.app)
                if (cleanPkg == cleanBlocked || cleanPkg.startsWith("$cleanBlocked.")) {
                    val displayName = appPackageToNameMap[cleanPkg] ?: cleanBlocked
                    return BlockedDomainMatch(cleanBlocked, displayName, isLotba = false)
                }

                // Raíz de marca del dominio coincidente con un segmento exacto del paquete
                val rootName = extractBrandRootFromDomain(cleanBlocked)
                if (rootName.length >= 4 && !PROTECTED_PLATFORM_ROOTS.contains(rootName) && pkgSegments.contains(rootName)) {
                    val displayName = appPackageToNameMap[cleanPkg] ?: rootName.replaceFirstChar { it.uppercase() }
                    return BlockedDomainMatch(cleanBlocked, displayName, isLotba = false)
                }
            }

            // 3. Coincidencia con lista oficial LOTBA (solo por segmento exacto de paquete no genérico)
            for (lotbaDom in lotbaBlockedDomains) {
                val cleanLotba = LotbaFilterEngine.normalizeDomain(lotbaDom)
                if (cleanLotba.isEmpty() || LotbaFilterEngine.isSafePlatformDomain(cleanLotba)) continue

                val rootName = extractBrandRootFromDomain(cleanLotba)
                if (rootName.length >= 4 && !PROTECTED_PLATFORM_ROOTS.contains(rootName) && pkgSegments.contains(rootName)) {
                    val displayName = appPackageToNameMap[cleanPkg] ?: rootName.replaceFirstChar { it.uppercase() }
                    return BlockedDomainMatch(cleanLotba, displayName, isLotba = true)
                }
            }

            return null
        }

        fun reloadBlockedDomains(context: Context) {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

            // 1. Cargar dominios personalizados del usuario
            val jsonCustom = prefs.getString(KEY_BLOCKED_DOMAINS, null)
            customBlockedDomains.clear()
            if (!jsonCustom.isNullOrBlank()) {
                try {
                    val array = JSONArray(jsonCustom)
                    for (i in 0 until array.length()) {
                        val d = LotbaFilterEngine.normalizeDomain(array.getString(i))
                        if (d.isNotEmpty() && !LotbaFilterEngine.isSafePlatformDomain(d)) {
                            customBlockedDomains.add(d)
                        }
                    }
                } catch (e: Exception) {
                }
            }

            // 2. Cargar dominios oficiales LOTBA por separado
            val jsonLotba = prefs.getString(KEY_LOTBA_DOMAINS, null)
            lotbaBlockedDomains.clear()
            if (!jsonLotba.isNullOrBlank()) {
                try {
                    val array = JSONArray(jsonLotba)
                    for (i in 0 until array.length()) {
                        val d = LotbaFilterEngine.normalizeDomain(array.getString(i))
                        if (d.isNotEmpty() && !LotbaFilterEngine.isSafePlatformDomain(d)) {
                            lotbaBlockedDomains.add(d)
                        }
                    }
                } catch (e: Exception) {
                }
            }

        }

        fun isCustomDomainBlocked(host: String): Boolean {
            val cleanHost = LotbaFilterEngine.normalizeDomain(host)
            if (cleanHost.isEmpty() || LotbaFilterEngine.isSafePlatformDomain(cleanHost)) return false
            if (customBlockedDomains.contains(cleanHost)) return true
            for (blocked in customBlockedDomains) {
                if (cleanHost.endsWith(".$blocked")) return true
            }
            return false
        }

        fun isLotbaDomainBlocked(host: String): Boolean {
            val cleanHost = LotbaFilterEngine.normalizeDomain(host)
            if (cleanHost.isEmpty() || LotbaFilterEngine.isSafePlatformDomain(cleanHost)) return false
            if (lotbaBlockedDomains.contains(cleanHost)) return true
            for (blocked in lotbaBlockedDomains) {
                if (cleanHost.endsWith(".$blocked")) return true
            }
            return false
        }

        /**
         * Verifica en el sistema Android si este servicio de accesibilidad se encuentra
         * realmente habilitado en la configuración del dispositivo.
         */
        fun isEnabled(context: Context): Boolean {
            if (isRunning.get()) {
                return true
            }

            val expectedComponent = ComponentName(context, ProtectionAccessibilityService::class.java)
            val expectedFlatten = expectedComponent.flattenToString()
            val expectedShort = expectedComponent.flattenToShortString()

            try {
                val am = context.getSystemService(Context.ACCESSIBILITY_SERVICE) as? AccessibilityManager
                if (am != null) {
                    val enabledServices = am.getEnabledAccessibilityServiceList(
                        AccessibilityServiceInfo.FEEDBACK_ALL_MASK
                    )
                    for (service in enabledServices) {
                        val serviceInfo = service.resolveInfo?.serviceInfo ?: continue
                        if (serviceInfo.packageName == context.packageName &&
                            serviceInfo.name == ProtectionAccessibilityService::class.java.name
                        ) {
                            return true
                        }
                    }
                }
            } catch (e: Exception) {
            }

            return try {
                val accessibilityEnabled = Settings.Secure.getInt(
                    context.contentResolver,
                    Settings.Secure.ACCESSIBILITY_ENABLED,
                    0
                )
                if (accessibilityEnabled != 1) {
                    return false
                }

                val enabledSetting = Settings.Secure.getString(
                    context.contentResolver,
                    Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
                ) ?: return false

                val splitter = TextUtils.SimpleStringSplitter(':')
                splitter.setString(enabledSetting)
                while (splitter.hasNext()) {
                    val componentName = splitter.next()
                    if (componentName.equals(expectedFlatten, ignoreCase = true) ||
                        componentName.equals(expectedShort, ignoreCase = true)
                    ) {
                        return true
                    }
                }
                false
            } catch (e: Exception) {
                false
            }
        }
    }

    private var lastBlockTimestamp = 0L
    private var lastVpnWatchdogCheckMs = 0L

    private val browserPackages = setOf(
        "com.android.chrome",
        "com.chrome.beta",
        "com.chrome.dev",
        "com.chrome.canary",
        "org.chromium.chrome",
        "com.google.android.apps.chrome",
        "com.google.android.googlequicksearchbox",
        "com.microsoft.emmx",
        "org.mozilla.firefox",
        "org.mozilla.firefox_beta",
        "org.mozilla.fenix",
        "com.opera.browser",
        "com.opera.mini.native",
        "com.opera.gx",
        "com.sec.android.app.sbrowser",
        "com.sec.android.app.sbrowser.beta",
        "com.brave.browser",
        "com.duckduckgo.mobile.android",
        "com.android.browser",
        "com.vivo.browser",
        "com.mi.globalbrowser",
        "com.coloros.browser"
    )

    private fun isProtectedSystemOrInputPackage(cleanPkg: String): Boolean {
        return cleanPkg == packageName ||
            cleanPkg == "android" ||
            cleanPkg == "com.android.systemui" ||
            cleanPkg == "com.android.settings" ||
            cleanPkg == "com.android.vending" ||
            cleanPkg == "com.google.android.gms" ||
            cleanPkg == "com.google.android.gsf" ||
            cleanPkg == "com.google.android.googlequicksearchbox" ||
            cleanPkg == "com.google.android.ext.services" ||
            cleanPkg == "com.google.android.permissioncontroller" ||
            cleanPkg == "com.android.permissioncontroller" ||
            cleanPkg.contains("launcher") ||
            cleanPkg.contains("inputmethod") ||
            cleanPkg.contains("keyboard") ||
            cleanPkg.contains("honeyboard") ||
            cleanPkg.contains("swiftkey") ||
            cleanPkg.contains("latinime") ||
            browserPackages.contains(cleanPkg)
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        isRunning.set(true)
        reloadRules(this)
        checkVpnWatchdogIfNeeded(force = true)
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (event == null) return

        // Watchdog ligero: verificar periódicamente VPN y sincronizar reglas en dispositivos protegidos
        checkVpnWatchdogIfNeeded(force = false)

        val pkgName = event.packageName?.toString() ?: return

        // 1. Bloqueo de aplicaciones restringidas (ej. WhatsApp)
        if (checkAndBlockApp(pkgName, event)) {
            return
        }

        // 2. Bloqueo de sitios web en navegadores (Chrome, Google App Custom Tabs, etc.)
        if (browserPackages.contains(pkgName.lowercase().trim())) {
            if (checkAndBlockBrowserUrl(pkgName, event)) {
                return
            }
        }

        // 3. Protección antidesinstalación y anti-manipulación de ajustes de VPN
        if (isAntiUninstallEnabled(this)) {
            checkAndBlockUninstall(pkgName, event)
            checkAndBlockVpnTampering(pkgName)
        }
    }

    private fun checkVpnWatchdogIfNeeded(force: Boolean) {
        val now = System.currentTimeMillis()
        if (!force && now - lastVpnWatchdogCheckMs < VPN_WATCHDOG_INTERVAL_MS) {
            return
        }
        lastVpnWatchdogCheckMs = now
        VpnWatchdogWorker.ensureVpnRunningIfExpected(this, "AccessibilityWatchdog")
        VpnWatchdogWorker.syncProtectedDeviceRulesIfDue(this, "AccessibilityWatchdog", force = force)
    }

    // --------------------------------------------------------------------------
    // LÓGICA DE BLOQUEO DE APLICACIONES
    // --------------------------------------------------------------------------
    private fun checkAndBlockApp(pkgName: String, event: AccessibilityEvent): Boolean {
        val cleanPkg = pkgName.lowercase().trim()

        // Nunca bloquear la propia app, teclados/IMEs, navegadores, launchers ni servicios base del sistema
        if (isProtectedSystemOrInputPackage(cleanPkg)) {
            return false
        }

        // 1. Reciprocidad: Evaluar si la aplicación corresponde a un sitio web bloqueado por el usuario o LOTBA
        val domainBlock = findBlockedDomainForApp(cleanPkg)
        if (domainBlock != null) {
            blockAppAttempt(appName = domainBlock.appDisplayName, fromSite = domainBlock.domain, isLotba = domainBlock.isLotba)
            return true
        }

        // 2. Evaluar según regla de app con límites de tiempo
        val rule = findMatchingAppRule(cleanPkg)
        if (rule != null) {
            if (isRuleLimitExceeded(this, rule)) {
                blockAppAttempt(rule.appName)
                return true
            }
            return false
        }

        // 3. Fallback de coincidencia directa
        var matchedAppName: String? = null
        for (blockedPkg in blockedAppPackages) {
            if (cleanPkg == blockedPkg || cleanPkg.startsWith("$blockedPkg.")) {
                matchedAppName = appPackageToNameMap[blockedPkg] ?: blockedPkg
                break
            }
        }

        if (matchedAppName != null) {
            blockAppAttempt(matchedAppName)
            return true
        }

        return false
    }

    private fun blockAppAttempt(appName: String, fromSite: String? = null, isLotba: Boolean = false) {
        val now = System.currentTimeMillis()
        if (now - lastBlockTimestamp < 1500) {
            return
        }
        lastBlockTimestamp = now


        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val userMode = prefs.getString(KEY_USER_MODE, "PARENT") ?: "PARENT"

        try {
            val intent = com.baprotege.BlockedScreenActivity.createIntent(
                context = applicationContext,
                type = "APP",
                targetName = appName,
                isLotba = isLotba,
                userMode = userMode,
                fromApp = null,
                fromSite = fromSite
            )
            startActivity(intent)
        } catch (e: Exception) {
        }

        recordBlockEvent("APP", appName, isLotba)
    }

    // --------------------------------------------------------------------------
    // LÓGICA DE BLOQUEO DE SITIOS WEB EN NAVEGADORES
    // --------------------------------------------------------------------------
    private fun isAddressBarCurrentlyEditing(root: AccessibilityNodeInfo?): Boolean {
        if (root == null) return false

        // 1. Si hay algún campo editable con foco de entrada (ej. usuario escribiendo en barra de URL o búsqueda)
        val focusedInput = root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
        if (focusedInput != null) {
            val isEditingInput = focusedInput.isEditable ||
                focusedInput.className?.toString()?.contains("EditText", ignoreCase = true) == true
            focusedInput.recycle()
            if (isEditingInput) {
                return true
            }
        }

        // 2. Comprobación explícita sobre los IDs conocidos de barras de dirección/búsqueda
        val urlIds = listOf(
            "com.android.chrome:id/url_bar",
            "com.android.chrome:id/search_box_text",
            "org.chromium.chrome:id/url_bar",
            "com.microsoft.emmx:id/url_bar",
            "com.sec.android.app.sbrowser:id/location_bar_edit_text",
            "com.opera.browser:id/url_field",
            "com.brave.browser:id/url_bar",
            "com.google.android.googlequicksearchbox:id/googleapp_search_box",
            "com.google.android.googlequicksearchbox:id/search_box"
        )
        for (id in urlIds) {
            val nodes = root.findAccessibilityNodeInfosByViewId(id)
            if (!nodes.isNullOrEmpty()) {
                for (node in nodes) {
                    val editing = node.isFocused && node.isEditable
                    node.recycle()
                    if (editing) {
                        return true
                    }
                }
            }
        }
        return false
    }

    private fun checkAndBlockBrowserUrl(pkgName: String, event: AccessibilityEvent): Boolean {
        val root = rootInActiveWindow ?: return false
        if (isAddressBarCurrentlyEditing(root)) {
            return false
        }

        val rawUrl = findUrlInActiveWindow(root, pkgName) ?: return false
        val trimmedRaw = rawUrl.trim()

        // Evitar bloquear mientras el usuario solo escribió 1 o 2 caracteres o una frase con espacios
        if (trimmedRaw.length <= 2 || trimmedRaw.contains(" ")) {
            return false
        }

        val cleanHost = extractHost(trimmedRaw)
        if (cleanHost.isEmpty() || !cleanHost.contains(".") || cleanHost.length < 4) {
            return false
        }

        // Evitar casos donde el host no tiene un TLD mínimo plausible (ej. "f." o "x.")
        val labels = cleanHost.split(".")
        if (labels.size < 2 || labels.any { it.isEmpty() } || labels.last().length < 2) {
            return false
        }

        // Nunca bloquear dominios críticos de infraestructura del sistema/Google
        if (LotbaFilterEngine.isSafePlatformDomain(cleanHost)) {
            return false
        }

        // 1. PRIMERO: ¿Es una URL correspondiente a una aplicación bloqueada por el usuario?
        val matchedAppRule = findAppRuleForDomain(cleanHost)
        if (matchedAppRule != null) {
            if (isRuleLimitExceeded(this, matchedAppRule)) {
                blockSiteAttempt(cleanHost, isLotba = false, fromApp = matchedAppRule.appName)
                return true
            }
        }

        // 2. SEGUNDO: ¿Es un sitio web personalizado bloqueado por el usuario?
        if (isCustomDomainBlocked(cleanHost)) {
            blockSiteAttempt(cleanHost, isLotba = false, fromApp = null)
            return true
        }

        // 3. TERCERO: ¿Forma parte de la lista oficial de apuestas ilegales de LOTBA?
        if (isLotbaDomainBlocked(cleanHost)) {
            blockSiteAttempt(cleanHost, isLotba = true, fromApp = null)
            return true
        }

        return false
    }

    private fun findUrlInActiveWindow(root: AccessibilityNodeInfo, pkgName: String): String? {
        try {
            val isGoogleApp = pkgName.equals("com.google.android.googlequicksearchbox", ignoreCase = true)
            val targetIds = if (isGoogleApp) {
                // En Google App inspeccionar únicamente barras de URL de Custom Tabs / navegador integrado
                listOf(
                    "com.google.android.googlequicksearchbox:id/url_bar",
                    "com.google.android.googlequicksearchbox:id/googleapp_browser_url_bar",
                    "com.google.android.googlequicksearchbox:id/browser_url",
                    "com.android.chrome:id/url_bar"
                )
            } else {
                listOf(
                    "com.android.chrome:id/url_bar",
                    "org.chromium.chrome:id/url_bar",
                    "com.microsoft.emmx:id/url_bar",
                    "org.mozilla.firefox:id/url_bar_title",
                    "org.mozilla.firefox:id/toolbar_title",
                    "com.sec.android.app.sbrowser:id/location_bar_edit_text",
                    "com.opera.browser:id/url_field",
                    "com.brave.browser:id/url_bar"
                )
            }
            for (id in targetIds) {
                val nodes = root.findAccessibilityNodeInfosByViewId(id)
                if (!nodes.isNullOrEmpty()) {
                    for (node in nodes) {
                        val isEditing = node.isFocused && node.isEditable
                        val candidate = if (!isEditing) {
                            node.text?.toString()?.trim()?.takeIf { it.isNotEmpty() }
                                ?: node.contentDescription?.toString()?.trim()?.takeIf { it.isNotEmpty() }
                        } else {
                            null
                        }
                        node.recycle()
                        if (candidate != null) {
                            return candidate
                        }
                    }
                }
            }

            return findUrlRecursively(root, 0)
        } catch (e: Exception) {
            return null
        }
    }

    private fun findUrlRecursively(node: AccessibilityNodeInfo?, depth: Int): String? {
        if (node == null || depth > 12) return null
        val viewId = node.viewIdResourceName?.lowercase() ?: ""
        if (
            (viewId.contains("url_bar") ||
                viewId.contains("location_bar") ||
                viewId.contains("address_bar")) &&
            !(node.isFocused && node.isEditable)
        ) {
            val candidate = node.text?.toString()?.trim()?.takeIf { it.isNotEmpty() }
                ?: node.contentDescription?.toString()?.trim()?.takeIf { it.isNotEmpty() }
            if (candidate != null) return candidate
        }
        val childCount = node.childCount
        for (i in 0 until childCount) {
            val child = node.getChild(i)
            val res = findUrlRecursively(child, depth + 1)
            child?.recycle()
            if (res != null) return res
        }
        return null
    }

    private fun extractHost(raw: String): String {
        var s = raw.lowercase().trim()
        if (s.startsWith("http://")) s = s.substring(7)
        if (s.startsWith("https://")) s = s.substring(8)
        if (s.startsWith("www.")) s = s.substring(4)
        val slashIdx = s.indexOf('/')
        if (slashIdx != -1) s = s.substring(0, slashIdx)
        val colonIdx = s.indexOf(':')
        if (colonIdx != -1) s = s.substring(0, colonIdx)
        val qIdx = s.indexOf('?')
        if (qIdx != -1) s = s.substring(0, qIdx)
        return s.trim()
    }

    private fun cleanBrowserAddressBar(root: AccessibilityNodeInfo?) {
        if (root == null) return
        try {
            // 1. Hacer clic en el botón de borrar/limpiar texto ("X") de Chrome si está visible
            val clearIds = listOf(
                "com.android.chrome:id/clear_button",
                "com.android.chrome:id/delete_button",
                "org.chromium.chrome:id/clear_button",
                "com.microsoft.emmx:id/clear_button"
            )
            for (id in clearIds) {
                val clearNodes = root.findAccessibilityNodeInfosByViewId(id)
                if (!clearNodes.isNullOrEmpty()) {
                    for (cn in clearNodes) {
                        cn.performAction(AccessibilityNodeInfo.ACTION_CLICK)
                        cn.recycle()
                    }
                }
            }

            // 2. Limpiar el texto directamente en el campo de la barra de direcciones
            val urlIds = listOf(
                "com.android.chrome:id/url_bar",
                "com.android.chrome:id/search_box_text",
                "org.chromium.chrome:id/url_bar",
                "com.microsoft.emmx:id/url_bar"
            )
            for (id in urlIds) {
                val urlNodes = root.findAccessibilityNodeInfosByViewId(id)
                if (!urlNodes.isNullOrEmpty()) {
                    for (un in urlNodes) {
                        val args = android.os.Bundle().apply {
                            putCharSequence(
                                AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE,
                                ""
                            )
                        }
                        un.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
                        un.recycle()
                    }
                }
            }
        } catch (e: Exception) {
        }
    }

    private fun blockSiteAttempt(domain: String, isLotba: Boolean = false, fromApp: String? = null) {
        val now = System.currentTimeMillis()
        if (now - lastBlockTimestamp < 1500) {
            return
        }
        lastBlockTimestamp = now


        cleanBrowserAddressBar(rootInActiveWindow)
        performGlobalAction(GLOBAL_ACTION_BACK)

        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val userMode = prefs.getString(KEY_USER_MODE, "PARENT") ?: "PARENT"

        try {
            val intent = com.baprotege.BlockedScreenActivity.createIntent(
                context = applicationContext,
                type = "SITE",
                targetName = domain,
                isLotba = isLotba,
                userMode = userMode,
                fromApp = fromApp
            ).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(intent)
        } catch (e: Exception) {
        }

        recordBlockEvent("SITE", domain, isLotba)
    }

    private fun recordBlockEvent(type: String, target: String, isLotba: Boolean = false) {
        try {
            val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val existing = prefs.getString(KEY_RECENT_BLOCK_EVENTS, "[]")
            val array = JSONArray(existing)
            val eventObj = JSONObject().apply {
                put("type", type)
                put("target", target)
                put("isLotba", isLotba)
                put("timestamp", System.currentTimeMillis())
            }
            array.put(eventObj)
            while (array.length() > 50) {
                array.remove(0)
            }
            prefs.edit().putString(KEY_RECENT_BLOCK_EVENTS, array.toString()).apply()
        } catch (e: Exception) {
        }
    }

    // --------------------------------------------------------------------------
    // LÓGICA DE PROTECCIÓN ANTIDESINSTALACIÓN
    // --------------------------------------------------------------------------
    private fun checkAndBlockUninstall(pkgName: String, event: AccessibilityEvent) {
        val isInstaller = pkgName.contains("packageinstaller") ||
                pkgName.contains("installer") ||
                pkgName == "com.android.settings"

        if (!isInstaller) return

        // 1. Revisar texto directo en el evento
        val eventTexts = event.text
        var mentionsTarget = false
        if (eventTexts != null) {
            for (cs in eventTexts) {
                val str = cs.toString().lowercase()
                if (str.contains("ba protege") || str.contains("baprotege")) {
                    mentionsTarget = true
                    break
                }
            }
        }

        // 2. Revisar la jerarquía de ventanas activas
        val rootNode = rootInActiveWindow
        if (!mentionsTarget && rootNode != null) {
            mentionsTarget = containsKeyword(rootNode, listOf("ba protege", "baprotege"))
        }

        if (!mentionsTarget) {
            return
        }

        // Si se trata de packageinstaller y menciona BA Protege+ -> Intento de desinstalación directo
        if (pkgName.contains("packageinstaller") || pkgName.contains("installer")) {
            blockUninstallAttempt()
            return
        }

        // Si se trata de com.android.settings -> Verificar si está en la ficha de aplicación de BA Protege+
        if (pkgName == "com.android.settings") {
            if (rootNode != null && containsKeyword(
                    rootNode,
                    listOf("desinstalar", "uninstall", "forzar detención", "force stop", "inhabilitar", "disable")
                )
            ) {
                blockUninstallAttempt()
            }
        }
    }

    /**
     * Protege la pantalla de configuración de VPN del sistema en dispositivos protegidos
     * (CHILD / ADULT) cuando el menor intenta desconectar u olvidar el perfil VPN de BA Protege+.
     * Respeta una ventana de gracia temporal cuando el responsable abre Ajustes de VPN desde la app
     * para configurar "VPN siempre activa".
     */
    private fun checkAndBlockVpnTampering(pkgName: String) {
        if (pkgName != "com.android.settings") return

        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val userMode = prefs.getString(KEY_USER_MODE, "PARENT") ?: "PARENT"
        if (userMode.equals("PARENT", ignoreCase = true)) {
            return
        }

        val graceUntil = prefs.getLong(KEY_VPN_SETTINGS_GRACE_UNTIL, 0L)
        if (System.currentTimeMillis() < graceUntil) {
            return
        }

        val rootNode = rootInActiveWindow ?: return
        val mentionsTarget = containsKeyword(rootNode, listOf("ba protege", "baprotege"))
        if (!mentionsTarget) return

        val vpnKeywords = listOf(
            "vpn siempre activa",
            "always-on vpn",
            "desconectar",
            "disconnect",
            "olvidar vpn",
            "forget vpn",
            "eliminar perfil vpn",
            "delete vpn",
            "bloquear conexiones sin vpn",
            "block connections without vpn"
        )
        if (containsKeyword(rootNode, vpnKeywords)) {
            val now = System.currentTimeMillis()
            if (now - lastBlockTimestamp < 1500) {
                return
            }
            lastBlockTimestamp = now

            recordSecurityEvent(
                "APP_FORCE_STOP",
                "Se bloqueó un intento de modificar o desconectar la VPN de BA Protege+ en Ajustes"
            )

            performGlobalAction(GLOBAL_ACTION_HOME)
            performGlobalAction(GLOBAL_ACTION_BACK)

            Handler(Looper.getMainLooper()).post {
                Toast.makeText(
                    applicationContext,
                    "La configuración de VPN de BA Protege+ está protegida.",
                    Toast.LENGTH_LONG
                ).show()
            }
        }
    }

    private fun containsKeyword(node: AccessibilityNodeInfo?, keywords: List<String>): Boolean {
        if (node == null) return false

        val text = node.text?.toString()?.lowercase() ?: ""
        val desc = node.contentDescription?.toString()?.lowercase() ?: ""

        for (kw in keywords) {
            if (text.contains(kw) || desc.contains(kw)) {
                return true
            }
        }

        val childCount = node.childCount
        for (i in 0 until childCount) {
            val child = node.getChild(i)
            if (child != null) {
                val found = containsKeyword(child, keywords)
                child.recycle()
                if (found) return true
            }
        }
        return false
    }

    private fun recordSecurityEvent(eventType: String, description: String) {
        try {
            val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val existing = prefs.getString(KEY_RECENT_SECURITY_EVENTS, "[]")
            val array = JSONArray(existing)
            val eventObj = JSONObject().apply {
                put("eventType", eventType)
                put("description", description)
                put("timestamp", System.currentTimeMillis())
            }
            array.put(eventObj)
            while (array.length() > 50) {
                array.remove(0)
            }
            prefs.edit().putString(KEY_RECENT_SECURITY_EVENTS, array.toString()).apply()
        } catch (e: Exception) {
        }
    }

    private fun blockUninstallAttempt() {
        val now = System.currentTimeMillis()
        if (now - lastBlockTimestamp < 1500) {
            return
        }
        lastBlockTimestamp = now

        recordSecurityEvent(
            "UNINSTALL_ATTEMPT",
            "Se detectó un intento de desinstalación o detención de BA Protege+"
        )

        // Enviar al Home del sistema para cancelar el diálogo o salir de ajustes
        performGlobalAction(GLOBAL_ACTION_HOME)
        performGlobalAction(GLOBAL_ACTION_BACK)

        Handler(Looper.getMainLooper()).post {
            Toast.makeText(
                applicationContext,
                "La desinstalación de BA Protege+ está bloqueada por la protección antidesinstalación.",
                Toast.LENGTH_LONG
            ).show()
        }
    }

    override fun onInterrupt() {
    }

    override fun onUnbind(intent: Intent?): Boolean {
        isRunning.set(false)
        return super.onUnbind(intent)
    }

    override fun onDestroy() {
        isRunning.set(false)
        super.onDestroy()
    }
}
