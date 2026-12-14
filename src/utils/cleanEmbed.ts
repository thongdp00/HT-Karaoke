export const CLEAN_PLAYER_STYLE_ID = 'ht-clean-player-css';

/**
 * Injected at the very top of <head> inside the same-origin /embed/:videoId document
 * so YouTube's title links, channel links, Watch-on-YouTube impressions, Share/Watch-Later/Copy-Link
 * buttons, watermark logos, info cards, pause overlays, ads, and end-screen links are never painted.
 * Pure CSS suppression keeps YouTube's internal DOM tree intact so base.js never crashes or stalls.
 */
export const CLEAN_PLAYER_CSS = `
.ytp-chrome-top,
.ytp-chrome-top-buttons,
.ytp-chrome-bottom,
.ytp-gradient-top,
.ytp-gradient-bottom,
.ytp-title,
.ytp-title-text,
.ytp-title-link,
.ytp-title-channel,
.ytp-title-channel-logo,
.ytp-title-channel-name,
.ytp-title-expanded,
.ytp-title-expanded-overlay,
.ytp-title-fullerscreen-link,
.ytp-shorts-title-channel,
.ytp-watch-later-button,
.ytp-show-watch-later-title,
.ytp-share-button,
.ytp-show-share-title,
.ytp-copylink-button,
.ytp-show-copylink-title,
.ytp-overflow-button,
.ytp-youtube-button,
.ytp-watermark,
.ytp-muted-autoplay-watermark,
.ytp-impression-link,
.ytp-music-impression-link,
.ytp-watch-on-youtube-button,
.ytp-continue-watching-button,
.ytp-youtube-music-button,
.ytp-cards-button,
.ytp-cards-teaser,
.ytp-show-cards-title,
.ytp-iv-video-content,
.iv-branding,
.ytp-ce-element,
.ytp-ce-link,
.ytp-ce-covering-overlay,
.ytp-ce-expanding-overlay,
.ytp-ce-video,
.ytp-ce-playlist,
.ytp-ce-channel,
.ytp-ce-website,
.ytp-ce-merchandise,
.ytp-paid-content-overlay,
.ytp-paid-content-overlay-link,
.ytp-suggested-action,
.ytp-pause-overlay,
.ytp-pause-overlay-container,
.ytp-pause-overlay-backdrop,
.ytp-expand-pause-overlay,
.ytp-endscreen-content,
.ytp-modern-endscreen-content,
.html5-endscreen,
.ytp-endscreen-takeover,
.ytp-endscreen-previous,
.ytp-endscreen-next,
.ytp-autonav-endscreen-upnext-container,
.ytp-upnext,
.ytp-watch-again-on-youtube-endscreen-more-videos-container,
.ytp-suggestion-link,
.ytp-related-title,
.ytp-scroll-min,
.ytp-related-scroll-container,
.ytp-cued-thumbnail-overlay,
.ytp-cued-thumbnail-overlay-image,
.ytp-thumbnail-overlay,
.ytp-thumbnail-overlay-image,
.ytp-large-play-button,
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
[aria-label*="Xem trên YouTube"],
[aria-label*="Watch on YouTube"],
.html5-video-player a[href*="youtube.com"],
.html5-video-player a[href*="youtu.be"],
.html5-video-player a.ytp-title-link,
.html5-video-player a.ytp-watermark,
.html5-video-player a.ytp-impression-link {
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
