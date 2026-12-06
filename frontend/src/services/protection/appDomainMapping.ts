// ==============================================================================
// Proyecto: BA Protege+
// Componente: Frontend Mobile (Bidirectional App <-> Domain Mapping)
// Archivo: src/services/protection/appDomainMapping.ts
// Descripción: Catálogo y funciones puras para el bloqueo recíproco entre
//              aplicaciones móviles y sus dominios web oficiales equivalentes.
// ==============================================================================

import type { BlockedAppRule, KnownAppMetadata } from './types';

/**
 * Mapa de aplicaciones populares a sus dominios web oficiales equivalentes.
 */
export const APP_TO_WEB_DOMAINS: Record<string, string[]> = {
  youtube: ['youtube.com', 'm.youtube.com', 'youtu.be', 'music.youtube.com', 'kids.youtube.com'],
  whatsapp: ['whatsapp.com', 'web.whatsapp.com'],
  tiktok: ['tiktok.com', 'm.tiktok.com'],
  instagram: ['instagram.com'],
  facebook: ['facebook.com', 'm.facebook.com', 'fb.com', 'messenger.com'],
  twitter: ['twitter.com', 'x.com', 'mobile.twitter.com'],
  x: ['x.com', 'twitter.com'],
  twitch: ['twitch.tv', 'm.twitch.tv'],
  netflix: ['netflix.com'],
  spotify: ['spotify.com', 'open.spotify.com'],
  reddit: ['reddit.com', 'm.reddit.com'],
  discord: ['discord.com', 'discord.gg'],
  telegram: ['telegram.org', 'web.telegram.org', 't.me'],
  roblox: ['roblox.com'],
  pinterest: ['pinterest.com'],
  snapchat: ['snapchat.com'],
  bet365: ['bet365.bet.ar', 'bet365.com'],
  betsson: ['betsson.bet.ar', 'betsson.com'],
  '1xbet': ['1xbet.com'],
  codere: ['codere.bet.ar', 'codere.com'],
  jugadon: ['jugadon.bet.ar'],
  bplay: ['bplay.bet.ar'],
  casinobuenosaires: ['casinobuenosairesonline.bet.ar'],
};

/**
 * Metadatos de aplicaciones conocidas para mapeo y derivación recíproca desde dominios web.
 */
export const KNOWN_APPS_METADATA: Record<string, KnownAppMetadata> = {
  youtube: { appName: 'YouTube', packageName: 'com.google.android.youtube' },
  whatsapp: { appName: 'WhatsApp', packageName: 'com.whatsapp' },
  tiktok: { appName: 'TikTok', packageName: 'com.zhiliaoapp.musically' },
  instagram: { appName: 'Instagram', packageName: 'com.instagram.android' },
  facebook: { appName: 'Facebook', packageName: 'com.facebook.katana' },
  twitter: { appName: 'X (Twitter)', packageName: 'com.twitter.android' },
  x: { appName: 'X (Twitter)', packageName: 'com.twitter.android' },
  twitch: { appName: 'Twitch', packageName: 'tv.twitch.android.app' },
  netflix: { appName: 'Netflix', packageName: 'com.netflix.mediaclient' },
  spotify: { appName: 'Spotify', packageName: 'com.spotify.music' },
  reddit: { appName: 'Reddit', packageName: 'com.reddit.frontpage' },
  discord: { appName: 'Discord', packageName: 'com.discord' },
  telegram: { appName: 'Telegram', packageName: 'org.telegram.messenger' },
  roblox: { appName: 'Roblox', packageName: 'com.roblox.client' },
  pinterest: { appName: 'Pinterest', packageName: 'com.pinterest' },
  snapchat: { appName: 'Snapchat', packageName: 'com.snapchat.android' },
  bet365: { appName: 'Bet365', packageName: 'com.bet365Wrapper.Bet365_Application' },
  betsson: { appName: 'Betsson', packageName: 'com.betsson.android' },
  '1xbet': { appName: '1xBet', packageName: 'org.xbet' },
  codere: { appName: 'Codere', packageName: 'ar.codere.club' },
  jugadon: { appName: 'Jugadon', packageName: 'ar.bet.jugadon' },
  bplay: { appName: 'bplay', packageName: 'com.bplayliga.app' },
  casinobuenosaires: { appName: 'Casino Buenos Aires', packageName: 'ar.bet.casinobuenosaires' },
};

/**
 * Resuelve aplicaciones móviles correspondientes a una lista de dominios web bloqueados (bidireccionalidad).
 * Al bloquear un sitio web (ej. facebook.com o youtube.com), su aplicación también se bloquea automáticamente.
 */
export function resolveAppsForWebDomains(domains: string[]): BlockedAppRule[] {
  const apps: BlockedAppRule[] = [];
  const matchedKeys = new Set<string>();

  for (const rawDomain of domains) {
    const clean = (rawDomain || '')
      .toLowerCase()
      .trim()
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .split('/')[0];
    if (!clean) continue;

    for (const [key, doms] of Object.entries(APP_TO_WEB_DOMAINS)) {
      const matchesDomain = doms.some(
        (d) => clean === d || clean.endsWith(`.${d}`) || d.endsWith(`.${clean}`)
      );
      const matchesKey = key.length >= 4 && clean.includes(key);

      if ((matchesDomain || matchesKey) && !matchedKeys.has(key)) {
        matchedKeys.add(key);
        const meta = KNOWN_APPS_METADATA[key] || {
          appName: key.charAt(0).toUpperCase() + key.slice(1),
          packageName: `com.${key}.android`,
        };
        apps.push({
          appName: meta.appName,
          packageName: meta.packageName,
          dailyLimitMinutes: undefined, // Bloqueo total
          webDomains: doms,
        });
      }
    }
  }

  return apps;
}

/**
 * Resuelve la lista de dominios web correspondientes a una aplicación dada su nombre y paquete.
 */
export function resolveWebDomainsForApp(appName: string, packageName?: string): string[] {
  const domains: string[] = [];
  const cleanName = (appName || '').toLowerCase().trim();
  const cleanPkg = (packageName || '').toLowerCase().trim();

  for (const [key, doms] of Object.entries(APP_TO_WEB_DOMAINS)) {
    if (cleanName.includes(key) || cleanPkg.includes(key)) {
      domains.push(...doms);
    }
  }

  if (cleanName.includes('.') && !cleanName.includes(' ')) {
    domains.push(cleanName);
  }

  return Array.from(new Set(domains));
}

/**
 * Incluye en los dominios personalizados los sitios web de apps con Bloqueo Total.
 */
export function collectCustomDomainsWithTotalBlockApps(
  activeCustomDomains: string[],
  activeCustomApps: BlockedAppRule[]
): string[] {
  const appDomainsForTotalBlock = activeCustomApps
    .filter((a) => a.dailyLimitMinutes === undefined || a.dailyLimitMinutes <= 0)
    .flatMap((a) => a.webDomains || []);

  return Array.from(new Set([...activeCustomDomains, ...appDomainsForTotalBlock]));
}

/**
 * Combina aplicaciones bloqueadas explícitamente con aquellas derivadas de sitios web bloqueados,
 * evitando duplicados y elevando a bloqueo total cuando corresponde.
 */
export function mergeBlockedAppsWithDerived(
  activeCustomApps: BlockedAppRule[],
  appsFromBlockedSites: BlockedAppRule[]
): BlockedAppRule[] {
  const allBlockedApps = [...activeCustomApps];

  for (const derivedApp of appsFromBlockedSites) {
    const existingIdx = allBlockedApps.findIndex(
      (app) =>
        (app.packageName &&
          derivedApp.packageName &&
          app.packageName.toLowerCase() === derivedApp.packageName.toLowerCase()) ||
        app.appName.toLowerCase() === derivedApp.appName.toLowerCase()
    );

    if (existingIdx >= 0) {
      allBlockedApps[existingIdx] = {
        ...allBlockedApps[existingIdx],
        dailyLimitMinutes: undefined,
        webDomains: Array.from(
          new Set([...(allBlockedApps[existingIdx].webDomains || []), ...derivedApp.webDomains])
        ),
      };
    } else {
      allBlockedApps.push({
        ...derivedApp,
        dailyLimitMinutes: derivedApp.dailyLimitMinutes,
      });
    }
  }

  return allBlockedApps;
}
