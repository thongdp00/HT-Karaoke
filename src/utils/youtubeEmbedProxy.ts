import type { SponsorBlockSegment } from '../types/karaoke';

export type { SponsorBlockSegment };

export const TIZENTUBE_STYLE_ID = 'ht-karaoke-player-css';
export const TIZENTUBE_RUNTIME_ID = 'ht-tizentube-runtime';

export const SPONSORBLOCK_CATEGORIES = [
  'sponsor',
  'selfpromo',
  'interaction',
  'intro',
  'outro',
  'music_offtopic',
  'filler',
] as const;

export interface SponsorCategoryMeta {
  label: string;
  color: string;
}

const SPONSOR_CATEGORY_MAP: Record<string, SponsorCategoryMeta> = {
  sponsor: { label: 'Tài trợ', color: '#10B981' },
  selfpromo: { label: 'Tự quảng bá', color: '#EAB308' },
  interaction: { label: 'Tương tác', color: '#EC4899' },
  intro: { label: 'Mở đầu', color: '#06B6D4' },
  outro: { label: 'Kết thúc', color: '#8B5CF6' },
  music_offtopic: { label: 'Nói ngoài bài hát', color: '#F97316' },
  filler: { label: 'Ngoài lề', color: '#F43F5E' },
};

export function getSponsorCategoryMeta(category: string): SponsorCategoryMeta {
  return SPONSOR_CATEGORY_MAP[category] || { label: 'Bỏ qua', color: '#10B981' };
}

export interface TimelineMarker {
  uuid: string;
  category: string;
  label: string;
  color: string;
  start: number;
  end: number;
  leftPct: number;
  widthPct: number;
}

export function computeTimelineMarkers(
  segments: SponsorBlockSegment[],
  durationSec: number
): TimelineMarker[] {
  if (!Number.isFinite(durationSec) || durationSec <= 0 || !Array.isArray(segments) || segments.length === 0) {
    return [];
  }
  const markers: TimelineMarker[] = [];
  for (const seg of segments) {
    const [rawStart, rawEnd] = seg.segment;
    const start = Math.max(0, Math.min(durationSec, rawStart));
    const end = Math.max(start, Math.min(durationSec, rawEnd));
    if (end <= start) continue;
    const leftPct = (start / durationSec) * 100;
    const widthPct = Math.max(0.8, ((end - start) / durationSec) * 100);
    const meta = getSponsorCategoryMeta(seg.category);
    markers.push({
      uuid: seg.UUID,
      category: seg.category,
      label: meta.label,
      color: meta.color,
      start,
      end,
      leftPct: Math.min(100, leftPct),
      widthPct: Math.min(100 - Math.min(100, leftPct), widthPct),
    });
  }
  return markers;
}

export const OVERLAY_HIDE_SELECTORS = [
  // 2026 YouTube embed outer controls container (sibling of #player)
  '#player-controls > *:not(yt-player-interstitial-renderer)',
  'ytm-custom-control',
  'ytm-watch-player-controls',
  '.ytmCustomControlHost',
  '.ytmWatchPlayerControlsHost',
  '#engagement-panel-wrapper',
  '#bottom-sheet-wrapper',
  // Top bar, video title, channel logo & name, chapter title
  '.ytp-chrome-top',
  '.ytp-chrome-top-buttons',
  '.ytp-chrome-bottom',
  '.ytp-gradient-top',
  '.ytp-gradient-bottom',
  '.ytp-title',
  '.ytp-title-text',
  '.ytp-title-link',
  '.ytp-title-subtext',
  '.ytp-title-beacon',
  '.ytp-title-notifications',
  '.ytp-title-channel',
  '.ytp-title-channel-logo',
  '.ytp-title-channel-name',
  '.ytp-title-enable-channel-logo',
  '.ytp-title-expanded',
  '.ytp-title-expanded-overlay',
  '.ytp-title-expanded-heading',
  '.ytp-title-expanded-title',
  '.ytp-title-expanded-subtitle',
  '.ytp-title-fullerscreen-link',
  '.ytp-hide-fullscreen-title',
  '.ytp-shorts-title-channel',
  '.ytp-shorts-title-channel-logo',
  '.ytp-shorts-title-expanded-heading',
  '.ytp-shorts-title-expanded-title',
  '.ytp-chapter-title',
  // Watch on YouTube, watermark, Share, Watch Later, Copy Link, Overflow
  '.ytp-watch-later-button',
  '.ytp-watch-later-icon',
  '.ytp-watch-later-title',
  '.ytp-show-watch-later-title',
  '.ytp-share-button',
  '.ytp-share-icon',
  '.ytp-share-panel',
  '.ytp-show-share-title',
  '.ytp-copylink-button',
  '.ytp-copylink-button-visible',
  '.ytp-copylink-icon',
  '.ytp-copylink-title',
  '.ytp-show-copylink-title',
  '.ytp-overflow-button',
  '.ytp-overflow-button-visible',
  '.ytp-overflow-panel',
  '.ytp-watermark',
  '.ytp-watermark-small',
  '.ytp-muted-autoplay-watermark',
  '.ytp-impression-link',
  '.ytp-impression-link-logo',
  '.ytp-impression-link-text',
  '.ytp-music-impression-link',
  '.ytp-watch-on-youtube-button',
  '.ytp-continue-watching-button',
  '.ytp-more-videos-button-title',
  '.ytp-youtube-button',
  // Creator End Screen cards (.ytp-ce-*)
  '.ytp-ce-element',
  '.ytp-ce-element-show',
  '.ytp-ce-element-shadow',
  '.ytp-ce-shown',
  '.ytp-ce-force-expand',
  '.ytp-ce-link',
  '.ytp-ce-shadow',
  '.ytp-ce-covering-overlay',
  '.ytp-ce-expanding-overlay',
  '.ytp-ce-expanding-overlay-background',
  '.ytp-ce-expanding-overlay-content',
  '.ytp-ce-expanding-image',
  '.ytp-ce-hide-button-container',
  '.ytp-ce-subscribe-container',
  '.ytp-ce-subscribe-button',
  '.ytp-ce-video',
  '.ytp-ce-playlist',
  '.ytp-ce-channel',
  '.ytp-ce-website',
  '.ytp-ce-merchandise',
  '.ytp-ce-large-round',
  '.ytp-ce-medium-round',
  '.ytp-ce-small-round',
  '.ytp-ce-top-left-quad',
  '.ytp-ce-top-right-quad',
  // Endscreens, fullscreen grid, modern videowall, pause & suggestion overlays
  '.ytp-endscreen-content',
  '.ytp-modern-endscreen-content',
  '.ytp-modern-endscreen-row-0',
  '.ytp-modern-endscreen-single-item',
  '.ytp-enable-horizontal-endscreen-shelf',
  '.html5-endscreen',
  '.ytp-endscreen-takeover',
  '.ytp-endscreen-previous',
  '.ytp-endscreen-next',
  '.ytp-endscreen-paginate',
  '.ytp-muted-autoplay-endscreen-overlay',
  '.ytp-related-on-error-overlay',
  '.ytp-autonav-endscreen-upnext-container',
  '.ytp-autonav-endscreen-more-videos',
  '.ytp-autonav-endscreen-link-container',
  '.ytp-autonav-endscreen-countdown-overlay',
  '.ytp-autonav-endscreen-countdown-container',
  '.ytp-autonav-endscreen-button-container',
  '.ytp-autonav-endscreen-topbar-container',
  '.ytp-upnext',
  '.ytp-watch-again-on-youtube-endscreen-more-videos-container',
  '.ytp-fullscreen-grid',
  '.ytp-fullscreen-grid-main-content',
  '.ytp-fullscreen-grid-stills-container',
  '.ytp-fullscreen-grid-hover-overlay',
  '.ytp-fullscreen-grid-header',
  '.ytp-fullscreen-grid-buttons-container',
  '.ytp-modern-videowall-still',
  '.ytp-videowall-still',
  '.ytp-suggestion-link',
  '.ytp-suggestion-overlay',
  '.ytp-suggestion-panel',
  '.ytp-suggestions',
  '.ytp-suggestions-container',
  '.ytp-suggestion-set',
  '.ytp-suggestion-card-with-margin',
  '.ytp-related-title',
  '.ytp-pause-overlay',
  '.ytp-pause-overlay-container',
  '.ytp-pause-overlay-backdrop',
  '.ytp-expand-pause-overlay',
  '.ytp-scroll-min',
  '.ytp-related-scroll-container',
  // Cover thumbnail & play button
  '.ytp-cued-thumbnail-overlay',
  '.ytp-cued-thumbnail-overlay-image',
  '.ytp-thumbnail-overlay',
  '.ytp-thumbnail-overlay-image',
  '.ytp-large-play-button',
  // Info cards, branding & timely actions
  '.ytp-iv-video-content',
  '.iv-branding',
  '.ytp-cards-teaser',
  '.ytp-cards-button',
  '.ytp-show-cards-title',
  '.ytp-suggested-action',
  '.ytp-suggested-action-container',
  '.ytp-suggested-action-badge',
  '.ytp-timely-actions-overlay',
  '.ytp-timely-actions-content',
  '.ytp-timely-shelf-overlay',
  '.ytp-paid-content-overlay',
  '.ytp-paid-content-overlay-link',
  // Ads & trending shelves
  '.video-ads',
  '.ytp-ad-module',
  '.ytp-ad-overlay-container',
  '.ytp-ad-player-overlay',
  '.ytp-ad-player-overlay-layout',
  '.ytp-ad-action-interstitial',
  '.ytp-ad-skip-button-container',
  '.ytp-ad-preview-container',
  '.ytp-ad-text',
  '.ytp-ad-progress-list',
  'ytd-ad-slot-renderer',
  'ytd-in-feed-ad-layout-renderer',
  'ytd-banner-promo-renderer',
  'ytd-rich-shelf-renderer',
  'ytd-reel-shelf-renderer',
  'ytm-rich-shelf-renderer',
  'ytlr-shelf-renderer',
  'ytlr-ad-overlay-renderer',
  '[data-is-trending="true"]',
  // Locale-agnostic aria labels & outbound links
  '[aria-label*="Video khác"]',
  '[aria-label*="More videos"]',
  '[aria-label*="Xem trên YouTube"]',
  '[aria-label*="Watch on YouTube"]',
  '[aria-label*="Chia sẻ"]',
  '[aria-label*="Share"]',
  '[aria-label*="Xem sau"]',
  '[aria-label*="Watch later"]',
  '[aria-label*="Sao chép liên kết"]',
  '[aria-label*="Copy link"]',
  '.html5-video-player a[href*="youtube.com"]',
  '.html5-video-player a[href*="youtu.be"]',
  '.html5-video-player a[href*="/channel/"]',
  '.html5-video-player a[href*="ServiceLogin"]',
  '#player-controls a[href*="youtube.com"]:not(yt-player-interstitial-renderer a)',
  '#player-controls a[href*="youtu.be"]:not(yt-player-interstitial-renderer a)',
  '#player-controls a[href*="/channel/"]:not(yt-player-interstitial-renderer a)',
  '#player-controls a[href*="ServiceLogin"]:not(yt-player-interstitial-renderer a)',
] as const;

export const TIZENTUBE_BLOCKED_SELECTOR_CSS = `
/* HT Karaoke Clean Stage CSS — suppress title, channel logo, Watch on YouTube, Share/Watch-Later/Copy-Link, endscreen cards & ads pre-paint */
${OVERLAY_HIDE_SELECTORS.join(',\n')},
iframe[src*="doubleclick"],
iframe[src*="googlesyndication"],
iframe[src*="googleadservices"],
iframe[src*="/pagead/"],
iframe[src*="adservice"],
iframe[src*="trending"],
iframe[src*="/feed/trending"],
iframe[src*="related"] {
  display: none !important;
  visibility: hidden !important;
  opacity: 0 !important;
  width: 0 !important;
  height: 0 !important;
  pointer-events: none !important;
}

html, body, #player, .html5-video-player, .html5-video-container {
  background-color: #000000 !important;
  margin: 0 !important;
  padding: 0 !important;
  width: 100% !important;
  height: 100% !important;
  overflow: hidden !important;
}

video.html5-main-video {
  width: 100% !important;
  height: 100% !important;
  left: 0 !important;
  top: 0 !important;
  object-fit: contain !important;
  background-color: #000000 !important;
}
`.trim();

const UNWANTED_DOM_SELECTORS = [
  'ytd-ad-slot-renderer',
  'ytd-in-feed-ad-layout-renderer',
  'ytd-banner-promo-renderer',
  'ytd-rich-shelf-renderer',
  'ytd-reel-shelf-renderer',
  'ytm-rich-shelf-renderer',
  'ytlr-shelf-renderer',
  'ytlr-ad-overlay-renderer',
  '[data-is-trending="true"]',
].join(', ');

const UNWANTED_IFRAME_PATTERNS = [
  'doubleclick',
  'googlesyndication',
  'googleadservices',
  '/pagead/',
  'adservice',
  'trending',
  '/feed/trending',
  'related',
  'recs',
];

const AD_AND_TRACKING_URL_PATTERNS = [
  '/pagead/',
  '/pcs/activeview',
  '/ptracking',
  '/api/stats/',
  '/generate_204',
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'adservice.google',
  'youtube.com/get_midroll_info',
];

const STRIPPABLE_JSON_KEYS = new Set([
  'adPlacements',
  'playerAds',
  'adSlots',
  'adBreakHeartbeatParams',
  'playerAdParams',
  'adInfoRenderer',
  'adBreakServiceRenderer',
  'instreamAdPlayerOverlayRenderer',
  'endscreen',
  'endscreenRenderer',
  'relatedVideos',
  'secondaryResults',
  'watchNextSecondaryResultsRenderer',
  'merchandiseShelfRenderer',
  'cardCollectionRenderer',
  'cuedThumbnailOverlay',
  'thumbnailOverlays',
  'thumbnailDetails',
  'thumbnail',
]);

export function isBlockedAdOrTrackingUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return AD_AND_TRACKING_URL_PATTERNS.some((pattern) => lower.includes(pattern));
}

export function isUnwantedIframeSrc(src: string): boolean {
  const lower = src.toLowerCase();
  if (!lower) return false;
  return UNWANTED_IFRAME_PATTERNS.some((pattern) => lower.includes(pattern));
}

export function stripYouTubeAdAndSuggestionPayloads<T>(input: T, seen = new WeakSet<object>()): T {
  if (input === null || typeof input !== 'object') {
    return input;
  }

  const obj = input as object;
  if (seen.has(obj)) {
    return input;
  }
  seen.add(obj);

  if (Array.isArray(input)) {
    for (let i = 0; i < input.length; i++) {
      stripYouTubeAdAndSuggestionPayloads(input[i], seen);
    }
    return input;
  }

  const record = input as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (STRIPPABLE_JSON_KEYS.has(key)) {
      delete record[key];
      continue;
    }
    stripYouTubeAdAndSuggestionPayloads(record[key], seen);
  }
  return input;
}

export function buildTizenTubeRuntimeScript(): string {
  return `
(function() {
  if (window.__HT_TIZENTUBE_ACTIVE__) return;
  window.__HT_TIZENTUBE_ACTIVE__ = true;
  window.HT_TIZENTUBE = {
    source: 'tizentube',
    adBlockActive: true,
    domObserverActive: true,
    removedNodes: 0,
    blockedRequests: 0
  };

  var STRIP_KEYS = {
    adPlacements: 1,
    playerAds: 1,
    adSlots: 1,
    adBreakHeartbeatParams: 1,
    playerAdParams: 1,
    adInfoRenderer: 1,
    adBreakServiceRenderer: 1,
    instreamAdPlayerOverlayRenderer: 1,
    endscreen: 1,
    endscreenRenderer: 1,
    relatedVideos: 1,
    secondaryResults: 1,
    watchNextSecondaryResultsRenderer: 1,
    merchandiseShelfRenderer: 1,
    cardCollectionRenderer: 1,
    cuedThumbnailOverlay: 1,
    thumbnailOverlays: 1,
    thumbnailDetails: 1,
    thumbnail: 1
  };

  function deepStrip(val, depth) {
    if (!val || typeof val !== 'object' || depth > 24) return val;
    if (Array.isArray(val)) {
      for (var i = 0; i < val.length; i++) deepStrip(val[i], depth + 1);
      return val;
    }
    var keys = Object.keys(val);
    for (var k = 0; k < keys.length; k++) {
      var key = keys[k];
      if (STRIP_KEYS[key]) {
        delete val[key];
      } else {
        deepStrip(val[key], depth + 1);
      }
    }
    return val;
  }

  function isAdUrl(u) {
    if (!u) return false;
    var s = String(u).toLowerCase();
    return (
      s.indexOf('/pagead/') !== -1 ||
      s.indexOf('/pcs/activeview') !== -1 ||
      s.indexOf('/ptracking') !== -1 ||
      s.indexOf('/api/stats/') !== -1 ||
      s.indexOf('/generate_204') !== -1 ||
      s.indexOf('doubleclick.net') !== -1 ||
      s.indexOf('googlesyndication.com') !== -1 ||
      s.indexOf('googleadservices.com') !== -1 ||
      s.indexOf('get_midroll_info') !== -1
    );
  }

  function isUnwantedIframe(el) {
    if (!el || el.tagName !== 'IFRAME') return false;
    var src = (el.getAttribute('src') || el.src || '').toLowerCase();
    if (!src) return false;
    return (
      src.indexOf('doubleclick') !== -1 ||
      src.indexOf('googlesyndication') !== -1 ||
      src.indexOf('googleadservices') !== -1 ||
      src.indexOf('/pagead/') !== -1 ||
      src.indexOf('adservice') !== -1 ||
      src.indexOf('trending') !== -1 ||
      src.indexOf('related') !== -1
    );
  }

  if (typeof window.fetch === 'function') {
    var origFetch = window.fetch.bind(window);
    window.fetch = function(input, init) {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      if (isAdUrl(url)) {
        window.HT_TIZENTUBE.blockedRequests++;
        return Promise.resolve(new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
      return origFetch(input, init).then(function(res) {
        if (url.indexOf('/youtubei/v1/player') !== -1 || url.indexOf('/youtubei/v1/next') !== -1 || url.indexOf('/youtubei/v1/browse') !== -1) {
          var clone = res.clone();
          return clone.json().then(function(json) {
            deepStrip(json, 0);
            return new Response(JSON.stringify(json), {
              status: res.status,
              statusText: res.statusText,
              headers: res.headers
            });
          }).catch(function() {
            return res;
          });
        }
        return res;
      });
    };
  }

  if (typeof window.XMLHttpRequest === 'function') {
    var origXhrOpen = window.XMLHttpRequest.prototype.open;
    var origXhrSend = window.XMLHttpRequest.prototype.send;
    window.XMLHttpRequest.prototype.open = function(method, url) {
      this.__htTizenUrl = url ? String(url) : '';
      this.__htTizenBlocked = isAdUrl(this.__htTizenUrl);
      if (this.__htTizenBlocked) {
        window.HT_TIZENTUBE.blockedRequests++;
        return;
      }
      return origXhrOpen.apply(this, arguments);
    };
    window.XMLHttpRequest.prototype.send = function() {
      if (this.__htTizenBlocked) {
        try {
          Object.defineProperty(this, 'readyState', { value: 4, configurable: true });
          Object.defineProperty(this, 'status', { value: 200, configurable: true });
          Object.defineProperty(this, 'responseText', { value: '{}', configurable: true });
          Object.defineProperty(this, 'response', { value: '{}', configurable: true });
        } catch (e) {}
        if (typeof this.onreadystatechange === 'function') this.onreadystatechange();
        if (typeof this.onload === 'function') this.onload();
        return;
      }
      return origXhrSend.apply(this, arguments);
    };
  }

  if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
    var origBeacon = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = function(url, data) {
      if (isAdUrl(url)) {
        window.HT_TIZENTUBE.blockedRequests++;
        return true;
      }
      return origBeacon(url, data);
    };
  }

  if (typeof HTMLImageElement !== 'undefined') {
    var imgSrcDesc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
    if (imgSrcDesc && imgSrcDesc.set) {
      Object.defineProperty(HTMLImageElement.prototype, 'src', {
        configurable: true,
        enumerable: imgSrcDesc.enumerable,
        get: imgSrcDesc.get,
        set: function(val) {
          if (isAdUrl(val)) {
            window.HT_TIZENTUBE.blockedRequests++;
            return;
          }
          return imgSrcDesc.set.call(this, val);
        }
      });
    }
  }

  var UNWANTED_SELECTOR = ${JSON.stringify(UNWANTED_DOM_SELECTORS)};
  var HIDE_SELECTOR = ${JSON.stringify(OVERLAY_HIDE_SELECTORS.join(', '))};
  var STYLE_ID = ${JSON.stringify(TIZENTUBE_STYLE_ID)};
  var CLEAN_CSS = ${JSON.stringify(TIZENTUBE_BLOCKED_SELECTOR_CSS)};
  var seenShadowRoots = typeof WeakSet === 'function' ? new WeakSet() : null;
  var hideTimer = null;

  function ensureStyleInRoot(root) {
    if (!root) return;
    try {
      var existing = root.getElementById ? root.getElementById(STYLE_ID) : root.querySelector('#' + STYLE_ID);
      if (!existing) {
        var st = document.createElement('style');
        st.id = STYLE_ID;
        st.textContent = CLEAN_CSS;
        if (root === document) {
          (document.head || document.documentElement).appendChild(st);
        } else {
          root.appendChild(st);
        }
      }
    } catch (e) {}
  }

  function forceHideElement(el) {
    if (!el || !el.style) return;
    el.style.setProperty('display', 'none', 'important');
    el.style.setProperty('visibility', 'hidden', 'important');
    el.style.setProperty('opacity', '0', 'important');
    el.style.setProperty('width', '0', 'important');
    el.style.setProperty('height', '0', 'important');
    el.style.setProperty('pointer-events', 'none', 'important');
  }

  function hideOverlaysInRoot(root) {
    if (!root || !root.querySelectorAll) return;
    try {
      var targets = root.querySelectorAll(HIDE_SELECTOR);
      for (var i = 0; i < targets.length; i++) {
        forceHideElement(targets[i]);
      }
    } catch (e) {}
    try {
      var all = root.querySelectorAll('ytm-custom-control, ytm-watch-player-controls, #player-controls *');
      for (var s = 0; s < all.length; s++) {
        var sr = all[s].shadowRoot;
        if (sr && (!seenShadowRoots || !seenShadowRoots.has(sr))) {
          if (seenShadowRoots) seenShadowRoots.add(sr);
          ensureStyleInRoot(sr);
          hideOverlaysInRoot(sr);
          observeRoot(sr);
        }
      }
    } catch (e) {}
  }

  function scheduleOverlaySweep() {
    if (hideTimer !== null) return;
    hideTimer = window.setTimeout(function() {
      hideTimer = null;
      ensureStyleInRoot(document);
      hideOverlaysInRoot(document);
    }, 60);
  }

  function isDirectlyUnwanted(el) {
    if (!el || el.nodeType !== 1) return false;
    if (isUnwantedIframe(el)) return true;
    try {
      return Boolean(el.matches && el.matches(UNWANTED_SELECTOR));
    } catch (e) {
      return false;
    }
  }

  function pruneNode(root) {
    if (!root || root.nodeType !== 1) return;
    if (isDirectlyUnwanted(root)) {
      root.remove();
      window.HT_TIZENTUBE.removedNodes++;
      return;
    }
    try {
      if (root.matches && root.matches(HIDE_SELECTOR)) {
        forceHideElement(root);
      }
    } catch (e) {}
    try {
      var nestedIframes = root.querySelectorAll('iframe');
      for (var i = 0; i < nestedIframes.length; i++) {
        if (isUnwantedIframe(nestedIframes[i])) {
          nestedIframes[i].remove();
          window.HT_TIZENTUBE.removedNodes++;
        }
      }
      var targets = root.querySelectorAll(UNWANTED_SELECTOR);
      for (var j = 0; j < targets.length; j++) {
        targets[j].remove();
        window.HT_TIZENTUBE.removedNodes++;
      }
      if (root.shadowRoot && (!seenShadowRoots || !seenShadowRoots.has(root.shadowRoot))) {
        if (seenShadowRoots) seenShadowRoots.add(root.shadowRoot);
        ensureStyleInRoot(root.shadowRoot);
        hideOverlaysInRoot(root.shadowRoot);
        observeRoot(root.shadowRoot);
      }
    } catch (e) {}
  }

  // Synchronous pre-paint DOM guard on appendChild / insertBefore
  var origAppend = Node.prototype.appendChild;
  Node.prototype.appendChild = function(child) {
    if (isDirectlyUnwanted(child)) {
      window.HT_TIZENTUBE.removedNodes++;
      return child;
    }
    var res = origAppend.apply(this, arguments);
    if (child && child.nodeType === 1) {
      pruneNode(child);
      scheduleOverlaySweep();
    }
    return res;
  };
  var origInsertBefore = Node.prototype.insertBefore;
  Node.prototype.insertBefore = function(child) {
    if (isDirectlyUnwanted(child)) {
      window.HT_TIZENTUBE.removedNodes++;
      return child;
    }
    var res = origInsertBefore.apply(this, arguments);
    if (child && child.nodeType === 1) {
      pruneNode(child);
      scheduleOverlaySweep();
    }
    return res;
  };

  var observedRoots = typeof WeakSet === 'function' ? new WeakSet() : null;

  function observeRoot(targetRoot) {
    if (!targetRoot) return;
    if (observedRoots) {
      if (observedRoots.has(targetRoot)) return;
      observedRoots.add(targetRoot);
    }
    var observer = new MutationObserver(function(mutations) {
      for (var m = 0; m < mutations.length; m++) {
        var added = mutations[m].addedNodes;
        for (var a = 0; a < added.length; a++) {
          pruneNode(added[a]);
        }
        if (mutations[m].type === 'attributes' && mutations[m].target) {
          pruneNode(mutations[m].target);
        }
      }
      scheduleOverlaySweep();
    });
    observer.observe(targetRoot, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['src', 'class', 'style']
    });
  }

  function startObserver() {
    var root = document.documentElement || document.body;
    if (!root) return;
    ensureStyleInRoot(document);
    pruneNode(root);
    hideOverlaysInRoot(document);
    observeRoot(root);
  }

  if (document.documentElement) {
    startObserver();
  } else {
    document.addEventListener('DOMContentLoaded', startObserver);
  }
  window.addEventListener('DOMContentLoaded', startObserver);
  window.addEventListener('load', scheduleOverlaySweep);
})();
`.trim();
}

function stripInlineJsonProperty(input: string, key: string): string {
  const token = `"${key}"`;
  let out = '';
  let idx = 0;

  while (idx < input.length) {
    const found = input.indexOf(token, idx);
    if (found === -1) {
      out += input.slice(idx);
      break;
    }

    let cursor = found + token.length;
    while (cursor < input.length && /\s/.test(input[cursor])) cursor++;
    if (input[cursor] !== ':') {
      out += input.slice(idx, cursor);
      idx = cursor;
      continue;
    }
    cursor++;
    while (cursor < input.length && /\s/.test(input[cursor])) cursor++;

    const opener = input[cursor];
    if (opener !== '{' && opener !== '[') {
      out += input.slice(idx, cursor);
      idx = cursor;
      continue;
    }

    const closer = opener === '{' ? '}' : ']';
    let depth = 0;
    let inString = false;
    let escaped = false;
    let end = cursor;

    while (end < input.length) {
      const ch = input[end];
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = !inString;
      } else if (!inString) {
        if (ch === opener) depth++;
        else if (ch === closer) {
          depth--;
          if (depth === 0) {
            end++;
            break;
          }
        }
      }
      end++;
    }

    if (depth !== 0) {
      out += input.slice(idx, cursor + 1);
      idx = cursor + 1;
      continue;
    }

    // Consume trailing comma if present, or leading comma if at object end
    let sliceStart = found;
    let afterEnd = end;
    while (afterEnd < input.length && /\s/.test(input[afterEnd])) afterEnd++;
    if (input[afterEnd] === ',') {
      afterEnd++;
    } else {
      let beforeStart = sliceStart - 1;
      while (beforeStart >= idx && /\s/.test(input[beforeStart])) beforeStart--;
      if (beforeStart >= idx && input[beforeStart] === ',') {
        sliceStart = beforeStart;
      }
      afterEnd = end;
    }

    out += input.slice(idx, sliceStart);
    idx = afterEnd;
  }

  return out;
}

export function injectTizenTubeIntoEmbedHtml(html: string, origin: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const styleTag = `<style id="${TIZENTUBE_STYLE_ID}">${TIZENTUBE_BLOCKED_SELECTOR_CSS}</style>`;
  const runtimeTag = `<script id="${TIZENTUBE_RUNTIME_ID}">${buildTizenTubeRuntimeScript()}</script>`;
  const headInjection = `${styleTag}\n${runtimeTag}`;

  let result = html;

  result = result.replace(/https:\/\/www\.youtube\.com\/youtubei\//g, `${cleanOrigin}/youtubei/`);
  result = result.replace(
    /https:\\\/\\\/www\.youtube\.com\\\/youtubei\\\//g,
    `${cleanOrigin.replace(/\//g, '\\/')}\\/youtubei\\/`
  );
  result = result.replace(/https:\/\/www\.youtube\.com\/s\//g, `${cleanOrigin}/s/`);
  result = result.replace(/https:\\\/\\\/www\.youtube\.com\\\/s\\\//g, `${cleanOrigin.replace(/\//g, '\\/')}\\/s\\/`);
  result = result.replace(/https?:\/\/www\.youtube\.com\/api\/stats\//g, `${cleanOrigin}/api/stats/`);
  result = result.replace(
    /https?:\\\/\\\/www\.youtube\.com\\\/api\\\/stats\\\//g,
    `${cleanOrigin.replace(/\//g, '\\/')}\\/api\\/stats\\/`
  );

  // Strip embedded ad, endscreen, card, related & cover thumbnail markers safely using balanced-brace parsing
  result = stripInlineJsonProperty(result, 'adPlacements');
  result = stripInlineJsonProperty(result, 'playerAds');
  result = stripInlineJsonProperty(result, 'adSlots');
  result = stripInlineJsonProperty(result, 'endscreen');
  result = stripInlineJsonProperty(result, 'endscreenRenderer');
  result = stripInlineJsonProperty(result, 'cardCollectionRenderer');
  result = stripInlineJsonProperty(result, 'relatedVideos');
  result = stripInlineJsonProperty(result, 'secondaryResults');
  result = stripInlineJsonProperty(result, 'cuedThumbnailOverlay');

  if (/<head[^>]*>/i.test(result)) {
    result = result.replace(/<head([^>]*)>/i, `<head$1>\n${headInjection}`);
  } else if (/<html[^>]*>/i.test(result)) {
    result = result.replace(/<html([^>]*)>/i, `<html$1><head>${headInjection}</head>`);
  } else {
    result = `${headInjection}\n${result}`;
  }

  return result;
}

export function extractWidgetApiUrl(iframeApiJs: string): string | null {
  const match = iframeApiJs.match(
    /https?:\\?\/\\?\/www\.youtube\.com\\?\/s\\?\/player\\?\/[^'"\s]+?www-widgetapi\.js/
  );
  if (!match) return null;
  return match[0].replace(/\\\//g, '/');
}

export function patchIframeApiScript(js: string, origin: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  let patched = js;
  patched = patched.replace(
    /https?:\\?\/\\?\/www\.youtube\.com\\?\/s\\?\/player\\?\/[^'"\s]+?www-widgetapi\.js/g,
    `${cleanOrigin}/api/tizentube/widgetapi.js`
  );
  patched = patched.replace(/https:\/\/www\.youtube\.com/g, cleanOrigin);
  return patched;
}

export function patchWidgetApiScript(js: string, origin: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  let patched = js;

  patched = patched.replace(/\.replace\(["']http:\/\/["'],\s*["']https:\/\/["']\)/g, '');
  patched = patched.replace(/\.replace\(["']http:["'],\s*["']https:["']\)/g, '');

  patched = patched.replace(/https:\/\/www\.youtube\.com\/embed\//g, `${cleanOrigin}/embed/`);
  patched = patched.replace(/https:\/\/www\.youtube-nocookie\.com\/embed\//g, `${cleanOrigin}/embed/`);
  patched = patched.replace(/(["'])https:\/\/www\.youtube\.com\1/g, `$1${cleanOrigin}$1`);

  return patched;
}

export function injectPlayerCssAndDomObserver(doc: Document | null | undefined): boolean {
  if (!doc) return false;
  try {
    const head = doc.head || doc.documentElement;
    if (!head) return false;

    if (!doc.getElementById(TIZENTUBE_STYLE_ID)) {
      const style = doc.createElement('style');
      style.id = TIZENTUBE_STYLE_ID;
      style.textContent = TIZENTUBE_BLOCKED_SELECTOR_CSS;
      head.appendChild(style);
    }

    if (!doc.getElementById(TIZENTUBE_RUNTIME_ID)) {
      const script = doc.createElement('script');
      script.id = TIZENTUBE_RUNTIME_ID;
      script.textContent = buildTizenTubeRuntimeScript();
      head.appendChild(script);
    }

    const unwanted = doc.querySelectorAll(UNWANTED_DOM_SELECTORS);
    unwanted.forEach((el) => el.remove());

    const iframes = doc.querySelectorAll('iframe');
    iframes.forEach((iframe) => {
      const src = iframe.getAttribute('src') || '';
      if (isUnwantedIframeSrc(src)) {
        iframe.remove();
      }
    });

    return true;
  } catch {
    return false;
  }
}

export function parseSponsorBlockSegments(raw: unknown): SponsorBlockSegment[] {
  if (!Array.isArray(raw)) return [];
  const valid: SponsorBlockSegment[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Partial<SponsorBlockSegment>;
    const seg = candidate.segment;
    if (
      Array.isArray(seg) &&
      seg.length === 2 &&
      typeof seg[0] === 'number' &&
      typeof seg[1] === 'number' &&
      Number.isFinite(seg[0]) &&
      Number.isFinite(seg[1]) &&
      seg[1] > seg[0] + 0.4
    ) {
      valid.push({
        UUID: String(candidate.UUID || `${seg[0]}_${seg[1]}`),
        category: String(candidate.category || 'sponsor'),
        segment: [seg[0], seg[1]],
        actionType: candidate.actionType ? String(candidate.actionType) : 'skip',
      });
    }
  }
  return valid.sort((a, b) => a.segment[0] - b.segment[0]);
}

export function findActiveSponsorSegment(
  segments: SponsorBlockSegment[],
  currentTimeSec: number,
  skippedIds: Set<string>
): SponsorBlockSegment | null {
  if (!Number.isFinite(currentTimeSec) || currentTimeSec < 0) return null;
  for (const seg of segments) {
    if (skippedIds.has(seg.UUID)) continue;
    const [start, end] = seg.segment;
    if (currentTimeSec >= start && currentTimeSec < end - 0.5) {
      return seg;
    }
  }
  return null;
}
