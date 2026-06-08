// ─── CONSTANTS ────────────────────────────────────────────────
const MAX_DYNAMIC_RULES = 4500;

// Only two lists — large enough, stable, no stack overflow
const FILTER_LISTS = [
  { name: 'EasyList',    url: 'https://easylist.to/easylist/easylist.txt' },
  { name: 'EasyPrivacy', url: 'https://easylist.to/easylist/easyprivacy.txt' }
];

// These domains get a guaranteed top score — they will always be in the 4500
const HIGH_VALUE_DOMAINS = new Set([
  'doubleclick.net', 'googlesyndication.com', 'adservice.google.com',
  'amazon-adsystem.com', 'ads.twitter.com', 'advertising.com',
  'taboola.com', 'outbrain.com', 'criteo.com', 'rubiconproject.com',
  'pubmatic.com', 'openx.net', 'appnexus.com', 'adnxs.com',
  'moatads.com', 'scorecardresearch.com', 'quantserve.com',
  'casalemedia.com', 'adtechus.com', 'yieldmanager.com',
  'adroll.com', 'smartadserver.com', 'adsrvr.org',
  'contextweb.com', 'sharethrough.com', 'sovrn.com',
  'google-analytics.com', 'ssl.google-analytics.com',
  'analytics.google.com', 'click.googleanalytics.com',
  'insights.hotjar.com', 'script.hotjar.com',
  'notify.bugsnag.com', 'browser.sentry-cdn.com',
  'pixel.facebook.com', 'an.facebook.com',
  'ads.linkedin.com', 'analytics.pointdrive.linkedin.com',
  'events.reddit.com', 'ads.pinterest.com', 'trk.pinterest.com',
  'ads.youtube.com', 'adtech.yahooinc.com', 'ads.yahoo.com',
  'adfox.yandex.ru', 'adfstat.yandex.ru',
    // Add these bare domains — EasyList uses these not the subdomains
  'hotjar.com',
  'mouseflow.com',
  'facebook.com',   // catches pixel.facebook.com AND an.facebook.com
  'linkedin.com',
  'pinterest.com',
  'bugsnag.com',
  'sentry.io',
  'newrelic.com',
  'mixpanel.com',
  'segment.com',
  'amplitude.com',
  'fullstory.com',
  'heap.io',
  'intercom.io',
  'clarity.ms',     // Microsoft Clarity tracker
    // Add to HIGH_VALUE_DOMAINS set
'pagead2.googleadservices.com',  // Google Ads gap
'an.facebook.com',               // Facebook gap  
'freshmarketer.com', 'fwtracks.freshmarketer.com',  // FreshWorks
'luckyorange.com', 'cdn.luckyorange.com',           // LuckyOrange
'stats.wp.com',                                      // Stats WP
'adtech.yahooinc.com', 'gemini.yahoo.com',          // Yahoo gaps
'metrika.yandex.ru', 'appmetrica.yandex.ru',        // Yandex gaps
'app.getsentry.com',                                 // Sentry gap
'adcolony.com',                                      // Adcolony
'media.net', 'static.media.net',                    // Media.net gaps
'unityads.unity3d.com',                             // Unity ads
// OEM trackers
'mistat.xiaomi.com', 'ad.xiaomi.com', 'miui.com',
'oppomobile.com', 'realmemobile.com',
'samsungads.com', 'smetrics.samsung.com',
'iadsdk.apple.com', 'api-adservices.apple.com',

// Yahoo gaps  
'adtech.yahooinc.com', 'gemini.yahoo.com',
'analytics.query.yahoo.com', 'log.fc.yahoo.com',

// Social gaps
'an.facebook.com', 'ads-api.twitter.com',
'ads.pinterest.com', 'log.pinterest.com',
'events.redditmedia.com',

// Unity ads
'unityads.unity3d.com',

// Yandex
'appmetrica.yandex.ru', 'metrika.yandex.ru',
'adfstat.yandex.ru',

// LuckyOrange gaps
'upload.luckyorange.net', 'cs.luckyorange.net',
'settings.luckyorange.net',
]);

const AD_KEYWORDS = [
  '/ads/', '/ad/', '/banner/', '/sponsor/', '/promo/',
  '/tracking/', '/tracker/', '/pixel/', '/beacon/',
  '/analytics/', '/telemetry/', '/impression/', '/click/'
];

let isFetching = false;

// ─── LISTENERS ────────────────────────────────────────────────
chrome.runtime.onInstalled.addListener(async () => {
  console.log('onInstalled fired');
  await chrome.storage.local.set({ totalBlocked: 0 });
  chrome.alarms.get('refreshEasyList', (alarm) => {
    if (!alarm) chrome.alarms.create('refreshEasyList', { periodInMinutes: 60 * 24 * 7 });
  });
  await fetchAndLoadAllLists();
});

chrome.runtime.onStartup.addListener(async () => {
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const hasDoubleclick = existing.some(r => r.condition?.urlFilter?.includes('doubleclick.net'));
  if (!hasDoubleclick) await fetchAndLoadAllLists();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'refreshEasyList') fetchAndLoadAllLists();
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'ADS_FOUND') {
    chrome.storage.local.get(['totalBlocked'], (result) => {
      const newTotal = (result.totalBlocked || 0) + message.count;
      chrome.storage.local.set({ totalBlocked: newTotal });
      chrome.action.setBadgeText({
        text: message.sessionTotal > 0 ? String(message.sessionTotal) : '',
        tabId: sender.tab.id
      });
      chrome.action.setBadgeBackgroundColor({ color: '#E53E3E' });
    });
  }
  return true;
});

// ─── YIELD ────────────────────────────────────────────────────
function yield_() {
  return new Promise(resolve => setTimeout(resolve, 0));
}

// ─── MAIN FUNCTION ────────────────────────────────────────────
async function fetchAndLoadAllLists() {
  if (isFetching) { console.log('Already fetching — skip'); return; }
  isFetching = true;

  try {
    const allRulesWithScores = [];
    const allCosmeticSelectors = new Set();

    for (const list of FILTER_LISTS) {
      try {
        console.log(`Fetching ${list.name}...`);
        const response = await fetch(list.url);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const text = await response.text();

        await yield_();
        const { networkRules, cosmeticSelectors } = parseInChunks(text);
        allRulesWithScores.push(...networkRules);
        cosmeticSelectors.forEach(s => allCosmeticSelectors.add(s));
        console.log(`✓ ${list.name}: ${networkRules.length} rules, ${cosmeticSelectors.length} selectors`);
        await yield_();

      } catch (err) {
        console.warn(`✗ ${list.name} failed:`, err.message);
      }
    }

    if (allRulesWithScores.length === 0) {
      console.error('No rules parsed');
      return;
    }

    console.log(`Total rules: ${allRulesWithScores.length}`);

    // Deduplicate by urlFilter — keep highest scored version of each
    const seen = new Map(); // urlFilter → rule with highest score
    allRulesWithScores.forEach(rule => {
      const key = rule.condition.urlFilter;
      if (!seen.has(key) || rule.score > seen.get(key).score) {
        seen.set(key, rule);
      }
    });
    const dedupedRules = [...seen.values()];
    console.log(`After dedup: ${dedupedRules.length} unique rules`);

    await yield_();

    // ── TWO-BUCKET SORT ───────────────────────────────────────
    // HIGH_VALUE_DOMAINS always go first, guaranteed in the 4500
    // Everything else sorted by score after them
    const highValueRules = dedupedRules.filter(r => {
      const m = r.condition.urlFilter.match(/^\|\|([a-zA-Z0-9.-]+)/);
      return m && HIGH_VALUE_DOMAINS.has(m[1]);
    });

    const regularRules = dedupedRules.filter(r => {
      const m = r.condition.urlFilter.match(/^\|\|([a-zA-Z0-9.-]+)/);
      return !(m && HIGH_VALUE_DOMAINS.has(m[1]));
    });

    // Sort each bucket by score
    highValueRules.sort((a, b) => b.score - a.score);
    regularRules.sort((a, b) => b.score - a.score);

    // Merge: high value first, then regular rules fill remaining slots
    const slotsForRegular = MAX_DYNAMIC_RULES - highValueRules.length;
    const merged = [...highValueRules, ...regularRules.slice(0, slotsForRegular)];

    console.log(`High value rules: ${highValueRules.length}`);
    console.log(`Regular rules: ${Math.min(regularRules.length, slotsForRegular)}`);
    console.log('Top 5:');
    merged.slice(0, 5).forEach(r =>
      console.log(`  score=${r.score} → ${r.condition.urlFilter}`)
    );

    // Strip scores + assign IDs — only at the very end
    const finalRules = merged.map(({ score, ...rule }, index) => ({
      ...rule,
      id: index + 1
    }));

    await loadNetworkRules(finalRules);

    await chrome.storage.local.set({
      cosmeticSelectors: [...allCosmeticSelectors].slice(0, 3000)
    });

    console.log(`✅ Done! ${finalRules.length} rules. #1: ${finalRules[0]?.condition?.urlFilter}`);

  } catch (err) {
    console.error('Fatal error:', err.message);
  } finally {
    isFetching = false;
  }
}

// ─── PARSE IN CHUNKS OF 5000 LINES ───────────────────────────
function parseInChunks(text) {
  const networkRules = [];
  const cosmeticSelectors = [];
  const lines = text.split('\n');
  const CHUNK_SIZE = 5000;

  for (let i = 0; i < lines.length; i += CHUNK_SIZE) {
    parseChunk(lines.slice(i, i + CHUNK_SIZE), networkRules, cosmeticSelectors);
  }

  return { networkRules, cosmeticSelectors };
}

function parseChunk(lines, networkRules, cosmeticSelectors) {
  lines.forEach(line => {
    line = line.trim();
    if (!line || line.startsWith('!') || line.startsWith('[')) return;
    if (line.startsWith('@@')) return;

    if (line.includes('##')) {
      const selector = line.split('##')[1];
      if (!selector || selector.includes(':-abp') || selector.includes(':has')) return;
      cosmeticSelectors.push(selector);
      return;
    }

    if (line.startsWith('||')) {
      const rule = parseNetworkRule(line);
      if (rule) networkRules.push(rule);
    }
  });
}

// ─── SCORE A SINGLE RULE ──────────────────────────────────────
function parseNetworkRule(line) {
  const urlFilter = line.split('$')[0].trim();
  if (urlFilter.length < 8) return null;
  if (urlFilter.includes('#')) return null;

  let score = 0;
  const domainMatch = urlFilter.match(/^\|\|([a-zA-Z0-9.-]+)/);
  const domain = domainMatch ? domainMatch[1] : '';
    // In parseNetworkRule — replace the isHighValue check
const isHighValue = domain && (
  HIGH_VALUE_DOMAINS.has(domain) ||  // exact match
  [...HIGH_VALUE_DOMAINS].some(hv => hv.endsWith('.' + domain)) // subdomain match
);

  // High value domains get a flat 100 — no other bonuses/penalties
  // This prevents keyword bonuses from pushing unknown domains above critical ones
  if (isHighValue) return buildRule(urlFilter, 100);

  // Regular rules — scored normally
  const isBroadDomain = /^\|\|[a-zA-Z0-9.-]+\^$/.test(urlFilter);
  if (isBroadDomain) score += 30;
  if (!urlFilter.includes('*')) score += 20;
  const hasAdKeyword = AD_KEYWORDS.some(kw => urlFilter.includes(kw));
  if (hasAdKeyword) score += 15;
  if (urlFilter.length < 30) score += 10;
  const wildcardCount = (urlFilter.match(/\*/g) || []).length;
  if (wildcardCount > 2) score -= 20;
  if (urlFilter.length > 80) score -= 10;

  return buildRule(urlFilter, score);
}

function buildRule(urlFilter, score) {
  return {
    score,
    id: 0,
    priority: 1,
    action: { type: 'block' },
    condition: {
      urlFilter,
      resourceTypes: ['script', 'image', 'xmlhttprequest', 'sub_frame', 'media', 'font']
    }
  };
}

// ─── LOAD INTO CHROME ─────────────────────────────────────────
async function loadNetworkRules(networkRules) {
  const existingRules = await chrome.declarativeNetRequest.getDynamicRules();
  const existingIds = existingRules.map(r => r.id);
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: existingIds,
    addRules: networkRules
  });
  console.log(`Chrome loaded: ${networkRules.length} rules`);
}