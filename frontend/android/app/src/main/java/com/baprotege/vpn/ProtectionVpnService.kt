/**
 * ==============================================================================
 * Proyecto: BA Protege+
 * Componente: Android Native Core (Motor de Protección VPN)
 * Archivo: ProtectionVpnService.kt
 * Descripción: Implementación de VpnService local de Android para interceptar tráfico de red,
 *              bloquear dominios LOTBA/personalizados y reportar telemetría de estado.
 * ==============================================================================
 */

package com.baprotege.vpn

import android.content.Context
import android.content.Intent
import android.net.VpnService
import android.os.Build
import android.os.ParcelFileDescriptor
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.io.FileInputStream
import java.io.FileOutputStream
import java.lang.ref.WeakReference
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.URL
import java.nio.ByteBuffer
import java.util.concurrent.atomic.AtomicBoolean

class ProtectionVpnService : VpnService(), Runnable {

    companion object {
        private const val TAG = "ProtectionVpnService"
        const val ACTION_START = "com.baprotege.vpn.START"
        const val ACTION_STOP = "com.baprotege.vpn.STOP"
        const val ACTION_STATUS_CHANGED = "com.baprotege.vpn.STATUS_CHANGED"
        const val EXTRA_IS_RUNNING = "is_running"
        const val EXTRA_REVOKED = "is_revoked"

        private const val PREFS_NAME = "ba_protege_settings_prefs"
        private const val KEY_PROTECTION_ENABLED = "protection_should_be_enabled"
        private const val KEY_RECENT_SECURITY_EVENTS = "key_recent_security_events"
        private const val KEY_PAIRED_DEVICE_UUID = "key_paired_device_uuid"
        private const val TELEMETRY_SECURITY_URL =
            "https://innova-lab-equipo-21-control-parental-ba-protege.up.railway.app/api/telemetry/events/security"

        private val isRunning = AtomicBoolean(false)
        @Volatile
        private var activeInstanceRef: WeakReference<ProtectionVpnService>? = null

        fun isProtectionActive(): Boolean = isRunning.get()

        /**
         * Consulta en tiempo real (API 29+) si el usuario activó "VPN siempre activa"
         * y/o "Bloquear conexiones sin VPN" (lockdown) para este servicio.
         *
         * @return Triple(alwaysOnDetectionSupported, isAlwaysOn, isLockdownEnabled)
         */
        fun getAlwaysOnState(): Triple<Boolean, Boolean, Boolean> {
            val instance = activeInstanceRef?.get()
            val running = isRunning.get() && instance != null
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val alwaysOn = if (running) {
                    runCatching { instance!!.isAlwaysOn }.getOrDefault(false)
                } else {
                    false
                }
                val lockdown = if (running) {
                    runCatching { instance!!.isLockdownEnabled }.getOrDefault(false)
                } else {
                    false
                }
                return Triple(true, alwaysOn, lockdown)
            }
            return Triple(false, false, false)
        }
    }

    private var vpnInterface: ParcelFileDescriptor? = null
    private var vpnThread: Thread? = null
    private lateinit var notificationManager: VpnNotificationManager
    private lateinit var filterEngine: LotbaFilterEngine

    override fun onCreate() {
        super.onCreate()
        notificationManager = VpnNotificationManager(this)
        filterEngine = LotbaFilterEngine.getInstance(this)
        activeInstanceRef = WeakReference(this)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val action = intent?.action ?: ACTION_START

        when (action) {
            ACTION_STOP -> stopProtection()
            ACTION_START, SERVICE_INTERFACE -> startProtection()
            else -> startProtection()
        }

        return START_STICKY
    }

    private fun startProtection() {
        if (isRunning.get()) {
            return
        }

        if (VpnService.prepare(this) != null) {
            cleanupStoppedState()
            return
        }

        try {
            val notification = notificationManager.buildProtectionNotification(
                isProtected = true,
                domainCount = filterEngine.getBlockedDomainsCount()
            )
            startForeground(VpnNotificationManager.NOTIFICATION_ID, notification)

            val builder = Builder().apply {
                setSession("BA Protege+ Local Filter")
                addAddress("10.0.0.2", 32)
                addDnsServer("1.1.1.1")
                addDnsServer("8.8.8.8")
                // Enrutamiento DNS-only: intercepta únicamente tráfico hacia los servidores DNS
                // sin secuestrar conexiones TCP/HTTPS normales del dispositivo.
                addRoute("1.1.1.1", 32)
                addRoute("8.8.8.8", 32)
                setBlocking(false)

                try {
                    addDisallowedApplication(packageName)
                    addDisallowedApplication("com.google.android.gms")
                } catch (e: Exception) {
                }
            }

            vpnInterface = builder.establish()

            if (vpnInterface != null) {
                isRunning.set(true)
                activeInstanceRef = WeakReference(this)
                broadcastStatus(active = true, revoked = false)
                vpnThread = Thread(this, "BAProtegeVpnThread").apply { start() }
            } else {
                cleanupStoppedState()
            }
        } catch (e: Exception) {
            cleanupStoppedState()
        }
    }

    private fun cleanupStoppedState(revoked: Boolean = false) {
        isRunning.set(false)
        try {
            vpnThread?.interrupt()
            vpnThread = null
            vpnInterface?.close()
            vpnInterface = null
        } catch (e: Exception) {
        }

        stopForeground(STOP_FOREGROUND_REMOVE)
        broadcastStatus(active = false, revoked = revoked)
        stopSelf()
    }

    private fun stopProtection() {
        if (!isRunning.get() && vpnInterface == null) return
        cleanupStoppedState(revoked = false)
    }

    override fun run() {
        val vpnFileDescriptor = vpnInterface?.fileDescriptor ?: return
        val inputStream = FileInputStream(vpnFileDescriptor)
        val outputStream = FileOutputStream(vpnFileDescriptor)
        val packet = ByteBuffer.allocate(32767)

        try {
            while (isRunning.get() && !Thread.interrupted()) {
                val length = inputStream.read(packet.array())
                if (length > 0) {
                    packet.limit(length)
                    processIpPacket(packet, outputStream)
                    packet.clear()
                } else {
                    Thread.sleep(50)
                }
            }
        } catch (e: InterruptedException) {
        } catch (e: Exception) {
        } finally {
            inputStream.close()
            outputStream.close()
        }
    }

    private fun processIpPacket(packet: ByteBuffer, outputStream: FileOutputStream) {
    val data = packet.array()
    val offset = packet.arrayOffset() + packet.position()
    val length = packet.limit() - packet.position()
    if (length < 28) return

    // Solo IPv4 (versión 4)
    val versionAndIhl = data[offset].toInt() and 0xFF
    val version = versionAndIhl ushr 4
    if (version != 4) return

    val ipHeaderLength = (versionAndIhl and 0x0F) * 4
    if (ipHeaderLength < 20 || length < ipHeaderLength + 8) return

    // Protocolo UDP == 17
    val protocol = data[offset + 9].toInt() and 0xFF
    if (protocol != 17) {
        // No es UDP: reenviar passthrough para no bloquear TCP/otros
        synchronized(outputStream) {
            outputStream.write(data, offset, length)
        }
        return
    }

    val udpOffset = offset + ipHeaderLength
    val srcPort = ((data[udpOffset].toInt() and 0xFF) shl 8) or (data[udpOffset + 1].toInt() and 0xFF)
    val dstPort = ((data[udpOffset + 2].toInt() and 0xFF) shl 8) or (data[udpOffset + 3].toInt() and 0xFF)
    if (dstPort != 53) {
        // No es DNS: reenviar passthrough
        synchronized(outputStream) {
            outputStream.write(data, offset, length)
        }
        return
    }

    val dnsOffset = udpOffset + 8
    val dnsLength = length - (ipHeaderLength + 8)
    if (dnsLength < 12) return

    val qname = extractDnsQueryName(data, dnsOffset, dnsLength) ?: return
    if (filterEngine.isDomainBlocked(qname)) {
        NativeBlockEventReporter.report(
            context = applicationContext,
            type = "SITE",
            target = qname,
            isLotba = null
        )
        val nxdomainPacket = buildDnsNxDomainIpPacket(
            requestIp = data,
            ipOffset = offset,
            ipHeaderLength = ipHeaderLength,
            udpOffset = udpOffset,
            srcPort = srcPort,
            dstPort = dstPort,
            dnsOffset = dnsOffset,
            dnsLength = dnsLength
        )
        if (nxdomainPacket != null) {
            synchronized(outputStream) {
                outputStream.write(nxdomainPacket)
            }
        }
        return
    }

    // Dominio permitido: reenviar consulta DNS por socket protegido con fallback a 8.8.8.8
    val dstIpBytes = ByteArray(4)
    System.arraycopy(data, offset + 16, dstIpBytes, 0, 4)
    val originalUpstream = InetAddress.getByAddress(dstIpBytes)
    val fallbackUpstream = InetAddress.getByName("8.8.8.8")

    val dnsPayload = ByteArray(dnsLength)
    System.arraycopy(data, dnsOffset, dnsPayload, 0, dnsLength)

    val dnsResponseBytes = queryUpstreamDnsWithFallback(
        dnsPayload = dnsPayload,
        primaryServer = originalUpstream,
        fallbackServer = fallbackUpstream
    ) ?: return

    val responseIpPacket = buildIpUdpPacket(
        srcIpBytes = dstIpBytes,
        dstIpBytes = data.copyOfRange(offset + 12, offset + 16),
        srcPort = 53,
        dstPort = srcPort,
        payload = dnsResponseBytes,
        payloadLength = dnsResponseBytes.size
    )
    synchronized(outputStream) {
        outputStream.write(responseIpPacket)
    }
}

private fun extractDnsQueryName(buf: ByteArray, start: Int, len: Int): String? {
    // Cabecera DNS = 12 bytes; pregunta inicia en start + 12
    var pos = start + 12
    val end = start + len
    val labels = mutableListOf<String>()

    while (pos < end) {
        val labelLen = buf[pos].toInt() and 0xFF
        if (labelLen == 0) {
            return if (labels.isNotEmpty()) labels.joinToString(".") else null
        }
        // Puntero de compresión DNS (dos bits superiores en 1)
        if ((labelLen and 0xC0) == 0xC0) return null
        pos += 1
        if (pos + labelLen > end) return null
        labels.add(String(buf, pos, labelLen, Charsets.US_ASCII))
        pos += labelLen
    }
    return null
}

private fun buildDnsNxDomainIpPacket(
    requestIp: ByteArray,
    ipOffset: Int,
    ipHeaderLength: Int,
    udpOffset: Int,
    srcPort: Int,
    dstPort: Int,
    dnsOffset: Int,
    dnsLength: Int
): ByteArray? {
    // Copiar cabecera DNS desde el inicio hasta el final de la primera pregunta (QNAME + QTYPE(2) + QCLASS(2))
    var qEnd = dnsOffset + 12
    val dnsEnd = dnsOffset + dnsLength
    while (qEnd < dnsEnd) {
        val l = requestIp[qEnd].toInt() and 0xFF
        if (l == 0) {
            qEnd += 5 // byte 0 + 2 bytes QTYPE + 2 bytes QCLASS
            break
        }
        if ((l and 0xC0) == 0xC0) return null
        qEnd += 1 + l
    }
    if (qEnd > dnsEnd) return null

    val questionSectionLen = qEnd - dnsOffset
    val dnsResponse = ByteArray(questionSectionLen)
    System.arraycopy(requestIp, dnsOffset, dnsResponse, 0, questionSectionLen)

    // Transaction ID se conserva igual; Flags: QR=1 (0x80), Opcode=0, AA=0, TC=0, RD=1 (0x01), RA=1 (0x80), RCODE=3 (NXDOMAIN)
    dnsResponse[2] = 0x81.toByte()
    dnsResponse[3] = 0x83.toByte()
    // QDCOUNT = 1
    dnsResponse[4] = 0x00
    dnsResponse[5] = 0x01
    // ANCOUNT, NSCOUNT, ARCOUNT = 0
    for (i in 6..11) dnsResponse[i] = 0x00

    val srcIp = requestIp.copyOfRange(ipOffset + 12, ipOffset + 16)
    val dstIp = requestIp.copyOfRange(ipOffset + 16, ipOffset + 20)

    return buildIpUdpPacket(
        srcIpBytes = dstIp,
        dstIpBytes = srcIp,
        srcPort = dstPort,
        dstPort = srcPort,
        payload = dnsResponse,
        payloadLength = dnsResponse.size
    )
}

private fun buildIpUdpPacket(
    srcIpBytes: ByteArray,
    dstIpBytes: ByteArray,
    srcPort: Int,
    dstPort: Int,
    payload: ByteArray,
    payloadLength: Int
): ByteArray {
    val udpLength = 8 + payloadLength
    val totalLength = 20 + udpLength
    val out = ByteArray(totalLength)

    // Cabecera IPv4 (20 bytes)
    out[0] = 0x45.toByte() // Version 4, IHL 5 (20 bytes)
    out[1] = 0x00
    out[2] = ((totalLength ushr 8) and 0xFF).toByte()
    out[3] = (totalLength and 0xFF).toByte()
    out[4] = 0x00
    out[5] = 0x01
    out[6] = 0x00
    out[7] = 0x00
    out[8] = 64 // TTL
    out[9] = 17 // UDP
    out[10] = 0x00 // Checksum IP en 0 para cálculo
    out[11] = 0x00
    System.arraycopy(srcIpBytes, 0, out, 12, 4)
    System.arraycopy(dstIpBytes, 0, out, 16, 4)

    val ipChecksum = computeIpChecksum(out, 0, 20)
    out[10] = ((ipChecksum ushr 8) and 0xFF).toByte()
    out[11] = (ipChecksum and 0xFF).toByte()

    // Cabecera UDP (8 bytes)
    out[20] = ((srcPort ushr 8) and 0xFF).toByte()
    out[21] = (srcPort and 0xFF).toByte()
    out[22] = ((dstPort ushr 8) and 0xFF).toByte()
    out[23] = (dstPort and 0xFF).toByte()
    out[24] = ((udpLength ushr 8) and 0xFF).toByte()
    out[25] = (udpLength and 0xFF).toByte()
    out[26] = 0x00 // Checksum UDP 0 es válido en IPv4
    out[27] = 0x00

    System.arraycopy(payload, 0, out, 28, payloadLength)
    return out
}

private fun computeIpChecksum(buf: ByteArray, offset: Int, length: Int): Int {
    var sum = 0
    var i = offset
    val end = offset + length
    while (i < end - 1) {
        val word = ((buf[i].toInt() and 0xFF) shl 8) or (buf[i + 1].toInt() and 0xFF)
        sum += word
        i += 2
    }
    if (i < end) {
        sum += ((buf[i].toInt() and 0xFF) shl 8)
    }
    while ((sum ushr 16) != 0) {
        sum = (sum and 0xFFFF) + (sum ushr 16)
    }
    return sum.inv() and 0xFFFF
}

    private fun queryUpstreamDnsWithFallback(
        dnsPayload: ByteArray,
        primaryServer: InetAddress,
        fallbackServer: InetAddress
    ): ByteArray? {
        sendDnsQuery(dnsPayload, primaryServer)?.let { return it }
        if (primaryServer.hostAddress != fallbackServer.hostAddress) {
            return sendDnsQuery(dnsPayload, fallbackServer)
        }
        return null
    }

    private fun sendDnsQuery(dnsPayload: ByteArray, server: InetAddress): ByteArray? {
        var socket: DatagramSocket? = null
        return try {
            socket = DatagramSocket()
            if (!protect(socket)) {
                return null
            }
            socket.soTimeout = 3000

            val outPacket = DatagramPacket(dnsPayload, dnsPayload.size, server, 53)
            socket.send(outPacket)

            val respBuffer = ByteArray(1500)
            val inPacket = DatagramPacket(respBuffer, respBuffer.size)
            socket.receive(inPacket)

            inPacket.data.copyOfRange(0, inPacket.length)
        } catch (_: Exception) {
            null
        } finally {
            socket?.close()
        }
    }

    private fun broadcastStatus(active: Boolean, revoked: Boolean = false) {
        val intent = Intent(ACTION_STATUS_CHANGED).apply {
            putExtra(EXTRA_IS_RUNNING, active)
            putExtra(EXTRA_REVOKED, revoked)
            setPackage(packageName)
        }
        sendBroadcast(intent)
    }

    private fun queueSecurityEventLocally(eventType: String, description: String) {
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
            Log.w(TAG, "No se pudo encolar evento de seguridad local: ${e.message}")
        }
    }

    private fun reportVpnRevokedImmediately() {
        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val deviceUuid = prefs.getString(KEY_PAIRED_DEVICE_UUID, null)?.trim()
        val description =
            "Se revocó o desconectó el filtro VPN de protección en el dispositivo"

        if (deviceUuid.isNullOrEmpty() || deviceUuid == "self" || deviceUuid == "local") {
            queueSecurityEventLocally("VPN_DISABLED", description)
            return
        }

        Thread({
            var sent = false
            var conn: HttpURLConnection? = null
            try {
                val url = URL(TELEMETRY_SECURITY_URL)
                conn = (url.openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    connectTimeout = 5000
                    readTimeout = 5000
                    doOutput = true
                    setRequestProperty("Content-Type", "application/json")
                }

                val body = JSONObject().apply {
                    put("deviceUuid", deviceUuid)
                    put("eventType", "VPN_DISABLED")
                    put("description", description)
                    put(
                        "metadata",
                        JSONObject().apply {
                            put("source", "ProtectionVpnService.onRevoke")
                            put("nativeTimestamp", System.currentTimeMillis())
                        }
                    )
                }.toString()

                conn.outputStream.use { os ->
                    os.write(body.toByteArray(Charsets.UTF_8))
                }

                val code = conn.responseCode
                sent = code in 200..299
                Log.i(TAG, "Reporte inmediato VPN_DISABLED al backend (HTTP $code)")
            } catch (e: Exception) {
                Log.w(TAG, "Falla reportando VPN_DISABLED al backend: ${e.message}")
            } finally {
                conn?.disconnect()
            }

            if (!sent) {
                queueSecurityEventLocally("VPN_DISABLED", description)
            }
        }, "BAProtegeVpnRevokeReporter").apply {
            isDaemon = true
            start()
        }
    }

    override fun onRevoke() {
        Log.w(TAG, "Conexión VPN revocada por el usuario, el sistema o por otra aplicación VPN")
        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val shouldBeEnabled = prefs.getBoolean(KEY_PROTECTION_ENABLED, false)
        val wasRunning = isRunning.get()

        cleanupStoppedState(revoked = true)

        if (shouldBeEnabled || wasRunning) {
            reportVpnRevokedImmediately()
        }
        super.onRevoke()
    }

    override fun onDestroy() {
        if (activeInstanceRef?.get() === this) {
            activeInstanceRef = null
        }
        stopProtection()
        super.onDestroy()
    }
}