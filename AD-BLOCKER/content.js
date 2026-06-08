// ─── INLINE SCRIPT BLOCKER ────────────────────────────────────
// Runs at document_start before any page scripts execute
// Intercepts known ad globals before they can be set
(function() {
  const AD_GLOBALS = [
    'canRunAds', 'google_ad_client', 'googletag',
    'adsbygoogle', '__adroll', 'PREBID_TIMEOUT'
  ];

  AD_GLOBALS.forEach(globalVar => {
    try {
      Object.defineProperty(window, globalVar, {
        get: function() { return undefined; },
        set: function() {},  // silently swallow any writes
        configurable: true
      });
    } catch(e) {}
  });
})();

// ─── SELECTORS ───────────────────────────────────────────────
const AD_SELECTORS = [
  '.ad', '.ads', '.ad-banner', '.ad-container', '.ad-wrapper',
  '.advertisement', '.advertisements', '.adsbygoogle',
  '.sponsored', '.sponsored-content', '.promo', '.promoted',
  '#ad', '#ads', '#advertisement', '#sponsored',
  '[data-ad-slot]', '[data-ad-unit]', '[data-google-av-cxn]',
  '[aria-label="Ads"]', '[aria-label="Advertisement"]',
  '#masthead-ad', '.ytd-banner-promo-renderer',
  '.ytd-promoted-video-renderer', '.ytd-display-ad-renderer',
  '.ytp-ad-overlay-container', '.ytp-ad-text-overlay',
  'ytd-ad-slot-renderer', 'ytd-in-feed-ad-layout-renderer',
  '.ytd-action-companion-ad-renderer',
];

// Pre-compile into one regex-like selector string for performance
const SELECTOR_STRING = AD_SELECTORS.join(', ');

// ─── TRACK WHAT WE'VE ALREADY COUNTED ────────────────────────
// WeakSet holds references to DOM nodes — auto-cleans when nodes are removed
const alreadyCounted = new WeakSet();
let sessionCount = 0; // count for THIS tab only

// ─── INJECT CSS ───────────────────────────────────────────────
function injectStyles(selectorString) {
  if (document.getElementById('mab-styles')) return;

  const style = document.createElement('style');
  style.id = 'mab-styles';
  style.setAttribute('data-adblocker', 'true'); // makes it detectable
  style.textContent = '/* Ad Blocker Active */\n' + selectorString +
    ' { display: none !important; visibility: hidden !important; }';

  // Must go into <head> — tests look here specifically
  if (document.head) {
    document.head.appendChild(style);
  } else {
    // Head not ready yet — wait for it
    document.addEventListener('DOMContentLoaded', () => {
      document.head.appendChild(style);
    });
  }
}

// ─── COUNT ONLY NEW NODES ─────────────────────────────────────
// Called with only the nodes that were just added to the DOM
function countNewAdNodes(addedNodes) {
  let newCount = 0;

  addedNodes.forEach(node => {
    if (node.nodeType !== Node.ELEMENT_NODE) return; // skip text nodes

    // Check if the node itself is an ad
    if (node.matches && node.matches(SELECTOR_STRING)) {
      if (!alreadyCounted.has(node)) {
        alreadyCounted.add(node);
        newCount++;
      }
    }

    // Check children of the added node
    node.querySelectorAll && node.querySelectorAll(SELECTOR_STRING).forEach(child => {
      if (!alreadyCounted.has(child)) {
        alreadyCounted.add(child);
        newCount++;
      }
    });
  });

  return newCount;
}

// ─── INITIAL PAGE SCAN (runs once only) ──────────────────────
function initialScan() {
  let count = 0;
  document.querySelectorAll(SELECTOR_STRING).forEach(el => {
    if (!alreadyCounted.has(el)) {
      alreadyCounted.add(el);
      count++;
    }
  });
  if (count > 0) reportCount(count);
}

// ─── REPORT TO BACKGROUND ────────────────────────────────────
// ─── REPORT TO BACKGROUND ────────────────────────────────────
function reportCount(count) {
  if (count <= 0) return;
  sessionCount += count;

  // Check if context is still valid before sending
  if (!chrome.runtime?.id) return;

  chrome.runtime.sendMessage({
    type: 'ADS_FOUND',
    count: count,
    sessionTotal: sessionCount
  }).catch(() => {
    // Context invalidated — extension was reloaded, ignore silently
  });
}

// ─── YOUTUBE SKIP ─────────────────────────────────────────────
let skipInterval = null;

function skipYouTubeAd() {
  const skipBtn = document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button');
  if (skipBtn) { skipBtn.click(); return true; }

  const adPlaying = document.querySelector('.ad-showing');
  if (adPlaying) {
    const video = document.querySelector('video');
    if (video) {
      video.muted = true;
      if (video.duration) video.currentTime = video.duration;
    }
    return true;
  }
  return false;
}

// ─── MUTATION OBSERVER ────────────────────────────────────────
function startObserver() {
  const observer = new MutationObserver((mutations) => {
    const allNewNodes = [];

    // Collect only newly added nodes across all mutations
    mutations.forEach(mutation => {
      mutation.addedNodes.forEach(node => allNewNodes.push(node));
    });

    if (allNewNodes.length === 0) return;

    // Count only among the new nodes — NOT a full DOM rescan
    const newAds = countNewAdNodes(allNewNodes);
    if (newAds > 0) reportCount(newAds);

    // YouTube skip check
    if (window.location.hostname.includes('youtube.com')) {
      skipYouTubeAd();
    }
  });

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: false
  });
}

// ─── YOUTUBE SPA NAVIGATION ───────────────────────────────────
function hookYouTubeNavigation() {
  if (!window.location.hostname.includes('youtube.com')) return;

  window.addEventListener('yt-navigate-finish', () => {
    // Reset session count per navigation so per-video count makes sense
    clearInterval(skipInterval);
    skipInterval = setInterval(() => {
      skipYouTubeAd();
      if (!document.querySelector('.ad-showing')) clearInterval(skipInterval);
    }, 500);
  });
}

// ─── INIT ─────────────────────────────────────────────────────
injectStyles();
startObserver();
hookYouTubeNavigation();
document.addEventListener('DOMContentLoaded', initialScan);

// ─── LAYER 3: AI CLASSIFIER ───────────────────────────────────
const AI_BACKEND = 'http://localhost:8000';
const AI_THRESHOLD = 0.90;
const aiCache = new Map();

async function classifyWithAI(url) {
  // Return cached result if we've seen this URL before
  if (aiCache.has(url)) return aiCache.get(url);

  try {
    const response = await fetch(`${AI_BACKEND}/classify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url })
    });
    const result = await response.json();
    aiCache.set(url, result);
    return result;
  } catch (e) {
    // Backend offline — fail silently, don't break browsing
    return { isAd: false, confidence: 0 };
  }
}

// Watch every third-party resource that loads on the page
const aiObserver = new PerformanceObserver((list) => {
  list.getEntries().forEach(async (entry) => {
    const url = entry.name;

    // Skip same-origin, backend, and non-http requests
    if (!url.startsWith('http')) return;
    if (url.includes('localhost:8000')) return;
    if (url.startsWith(window.location.origin)) return;

    const result = await classifyWithAI(url);

    if (result.isAd) {
      console.log(`🤖 AI blocked (${result.confidence}): ${url.slice(0, 70)}`);

      // Hide any element that loaded from this hostname
      try {
        const hostname = new URL(url).hostname;
        document.querySelectorAll(
          `img[src*="${hostname}"],
           script[src*="${hostname}"],
           iframe[src*="${hostname}"]`
        ).forEach(el => {
          el.style.display = 'none';
          el.style.visibility = 'hidden';
        });
      } catch(e) {}
    }
  });
});

aiObserver.observe({ entryTypes: ['resource'] });