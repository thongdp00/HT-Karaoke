export const CLEAN_PLAYER_STYLE_ID = 'ht-clean-player-css';

/**
 * Injected at the very top of <head> inside the same-origin /embed/:videoId document
 * so YouTube's title links, channel links, Watch-on-YouTube impressions, Share/Watch-Later/Copy-Link
 * buttons, watermark logos, info cards, pause overlays, ads, and end-screen links are never painted.
 * Pure CSS suppression keeps YouTube's internal DOM tree intact so base.js never crashes or stalls.
 */
export const CLEAN_PLAYER_CSS = `
/* 2026 YouTube embed outer controls container (sibling of #player) */
#player-controls > *:not(yt-player-interstitial-renderer),
ytm-custom-control,
ytm-watch-player-controls,
.ytmCustomControlHost,
.ytmWatchPlayerControlsHost,
#engagement-panel-wrapper,
#bottom-sheet-wrapper,

/* Top bar, video title, channel logo & name, chapter title */
.ytp-chrome-top,
.ytp-chrome-top-buttons,
.ytp-chrome-bottom,
.ytp-gradient-top,
.ytp-gradient-bottom,
.ytp-title,
.ytp-title-text,
.ytp-title-link,
.ytp-title-subtext,
.ytp-title-beacon,
.ytp-title-notifications,
.ytp-title-channel,
.ytp-title-channel-logo,
.ytp-title-channel-name,
.ytp-title-enable-channel-logo,
.ytp-title-expanded,
.ytp-title-expanded-overlay,
.ytp-title-expanded-heading,
.ytp-title-expanded-title,
.ytp-title-expanded-subtitle,
.ytp-title-fullerscreen-link,
.ytp-hide-fullscreen-title,
.ytp-shorts-title-channel,
.ytp-shorts-title-channel-logo,
.ytp-shorts-title-expanded-heading,
.ytp-shorts-title-expanded-title,
.ytp-chapter-title,

/* Share, Watch Later, Copy Link, Overflow & Watch on YouTube buttons */
.ytp-watch-later-button,
.ytp-watch-later-icon,
.ytp-watch-later-title,
.ytp-show-watch-later-title,
.ytp-share-button,
.ytp-share-icon,
.ytp-share-panel,
.ytp-show-share-title,
.ytp-copylink-button,
.ytp-copylink-button-visible,
.ytp-copylink-icon,
.ytp-copylink-title,
.ytp-show-copylink-title,
.ytp-overflow-button,
.ytp-overflow-button-visible,
.ytp-overflow-panel,
.ytp-youtube-button,
.ytp-watermark,
.ytp-watermark-small,
.ytp-muted-autoplay-watermark,
.ytp-impression-link,
.ytp-impression-link-logo,
.ytp-impression-link-text,
.ytp-music-impression-link,
.ytp-watch-on-youtube-button,
.ytp-continue-watching-button,
.ytp-more-videos-button-title,
.ytp-youtube-music-button,

/* Info cards, branding & timely actions */
.ytp-cards-button,
.ytp-cards-teaser,
.ytp-show-cards-title,
.ytp-iv-video-content,
.iv-branding,
.ytp-timely-actions-overlay,
.ytp-timely-actions-content,
.ytp-timely-shelf-overlay,
.ytp-paid-content-overlay,
.ytp-paid-content-overlay-link,
.ytp-suggested-action,
.ytp-suggested-action-container,
.ytp-suggested-action-badge,

/* Creator End Screen cards (.ytp-ce-*) */
.ytp-ce-element,
.ytp-ce-element-show,
.ytp-ce-element-shadow,
.ytp-ce-shown,
.ytp-ce-force-expand,
.ytp-ce-link,
.ytp-ce-shadow,
.ytp-ce-covering-overlay,
.ytp-ce-expanding-overlay,
.ytp-ce-expanding-overlay-background,
.ytp-ce-expanding-overlay-content,
.ytp-ce-expanding-image,
.ytp-ce-hide-button-container,
.ytp-ce-subscribe-container,
.ytp-ce-subscribe-button,
.ytp-ce-video,
.ytp-ce-playlist,
.ytp-ce-channel,
.ytp-ce-website,
.ytp-ce-merchandise,
.ytp-ce-large-round,
.ytp-ce-medium-round,
.ytp-ce-small-round,
.ytp-ce-top-left-quad,
.ytp-ce-top-right-quad,

/* Pause overlay, endscreen grids, modern videowall & suggestions */
.ytp-pause-overlay,
.ytp-pause-overlay-container,
.ytp-pause-overlay-backdrop,
.ytp-expand-pause-overlay,
.ytp-endscreen-content,
.ytp-modern-endscreen-content,
.ytp-modern-endscreen-row-0,
.ytp-modern-endscreen-single-item,
.ytp-enable-horizontal-endscreen-shelf,
.html5-endscreen,
.ytp-endscreen-takeover,
.ytp-endscreen-previous,
.ytp-endscreen-next,
.ytp-endscreen-paginate,
.ytp-muted-autoplay-endscreen-overlay,
.ytp-related-on-error-overlay,
.ytp-autonav-endscreen-upnext-container,
.ytp-autonav-endscreen-more-videos,
.ytp-autonav-endscreen-link-container,
.ytp-autonav-endscreen-countdown-overlay,
.ytp-autonav-endscreen-countdown-container,
.ytp-autonav-endscreen-button-container,
.ytp-autonav-endscreen-topbar-container,
.ytp-upnext,
.ytp-watch-again-on-youtube-endscreen-more-videos-container,
.ytp-fullscreen-grid,
.ytp-fullscreen-grid-main-content,
.ytp-fullscreen-grid-stills-container,
.ytp-fullscreen-grid-hover-overlay,
.ytp-fullscreen-grid-header,
.ytp-fullscreen-grid-buttons-container,
.ytp-modern-videowall-still,
.ytp-videowall-still,
.ytp-suggestion-link,
.ytp-suggestion-overlay,
.ytp-suggestion-panel,
.ytp-suggestions,
.ytp-suggestions-container,
.ytp-suggestion-set,
.ytp-suggestion-card-with-margin,
.ytp-related-title,
.ytp-scroll-min,
.ytp-related-scroll-container,

/* Initial thumbnail & play button */
.ytp-cued-thumbnail-overlay,
.ytp-cued-thumbnail-overlay-image,
.ytp-thumbnail-overlay,
.ytp-thumbnail-overlay-image,
.ytp-large-play-button,

/* Ads */
.video-ads,
.ytp-ad-module,
.ytp-ad-overlay-container,
.ytp-ad-player-overlay,
.ytp-ad-player-overlay-layout,
.ytp-ad-action-interstitial,
.ytp-ad-skip-button-container,
.ytp-ad-preview-container,
.ytp-ad-message-overlay,
.ytp-error-content-wrap-subreason a,

/* Locale-agnostic aria-label & outbound YouTube link blockers */
[aria-label*="Xem trên YouTube"],
[aria-label*="Watch on YouTube"],
[aria-label*="Chia sẻ"],
[aria-label*="Share"],
[aria-label*="Xem sau"],
[aria-label*="Watch later"],
[aria-label*="Sao chép liên kết"],
[aria-label*="Copy link"],
[aria-label*="Video khác"],
[aria-label*="More videos"],
.html5-video-player a[href*="youtube.com"],
.html5-video-player a[href*="youtu.be"],
.html5-video-player a[href*="/channel/"],
.html5-video-player a[href*="ServiceLogin"],
.html5-video-player a.ytp-title-link,
.html5-video-player a.ytp-watermark,
.html5-video-player a.ytp-impression-link,
#player-controls a[href*="youtube.com"]:not(yt-player-interstitial-renderer a),
#player-controls a[href*="youtu.be"]:not(yt-player-interstitial-renderer a),
#player-controls a[href*="/channel/"]:not(yt-player-interstitial-renderer a),
#player-controls a[href*="ServiceLogin"]:not(yt-player-interstitial-renderer a) {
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
    `${cleanOrigin}/api/yt-clean/widgetapi.js`
  );
  patched = patched.replace(/https:\/\/www\.youtube\.com/g, cleanOrigin);
  return patched;
}

export function patchWidgetApiScript(js: string, origin: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  let patched = js;

  // Preserve http://localhost in dev by preventing forced http->https rewrite on same-origin host
  patched = patched.replace(/\.replace\(["']http:\/\/["'],\s*["']https:\/\/["']\)/g, '');
  patched = patched.replace(/\.replace\(["']http:["'],\s*["']https:["']\)/g, '');

  patched = patched.replace(/https:\/\/www\.youtube\.com\/embed\//g, `${cleanOrigin}/embed/`);
  patched = patched.replace(/https:\/\/www\.youtube-nocookie\.com\/embed\//g, `${cleanOrigin}/embed/`);
  patched = patched.replace(/(["'])https:\/\/www\.youtube\.com\1/g, `$1${cleanOrigin}$1`);

  return patched;
}

export function injectCleanCssIntoEmbedHtml(html: string, origin: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const escapedOrigin = cleanOrigin.replace(/\//g, '\\/');
  const styleTag = `<style id="${CLEAN_PLAYER_STYLE_ID}">${CLEAN_PLAYER_CSS}</style>`;

  let result = html;
  result = result.replace(/https:\/\/www\.youtube\.com\/youtubei\//g, `${cleanOrigin}/youtubei/`);
  result = result.replace(/https:\\\/\\\/www\.youtube\.com\\\/youtubei\\\//g, `${escapedOrigin}\\/youtubei\\/`);
  result = result.replace(/https:\/\/www\.youtube\.com\/s\//g, `${cleanOrigin}/s/`);
  result = result.replace(/https:\\\/\\\/www\.youtube\.com\\\/s\\\//g, `${escapedOrigin}\\/s\\/`);
  result = result.replace(/https?:\/\/www\.youtube\.com\/api\/stats\//g, `${cleanOrigin}/api/stats/`);
  result = result.replace(/https?:\\\/\\\/www\.youtube\.com\\\/api\\\/stats\\\//g, `${escapedOrigin}\\/api\\/stats\\/`);

  if (/<head[^>]*>/i.test(result)) {
    result = result.replace(/<head([^>]*)>/i, `<head$1>\n${styleTag}`);
  } else if (/<html[^>]*>/i.test(result)) {
    result = result.replace(/<html([^>]*)>/i, `<html$1><head>${styleTag}</head>`);
  } else {
    result = `${styleTag}\n${result}`;
  }

  return result;
}

export function injectCleanPlayerCss(doc: Document | null | undefined): boolean {
  if (!doc) return false;
  try {
    const head = doc.head || doc.documentElement;
    if (!head) return false;
    if (!doc.getElementById(CLEAN_PLAYER_STYLE_ID)) {
      const style = doc.createElement('style');
      style.id = CLEAN_PLAYER_STYLE_ID;
      style.textContent = CLEAN_PLAYER_CSS;
      head.appendChild(style);
    }
    return true;
  } catch {
    return false;
  }
}
