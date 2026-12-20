import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLEAN_PLAYER_CSS,
  CLEAN_PLAYER_STYLE_ID,
  extractWidgetApiUrl,
  injectCleanCssIntoEmbedHtml,
  patchIframeApiScript,
  patchWidgetApiScript,
} from './cleanEmbed.ts';

test('CLEAN_PLAYER_CSS hides YouTube links, title bar, channel logo, watermark, watch-on-youtube, share, watch-later, copy-link, 2026 controls, and endscreen cards', () => {
  for (const selector of [
    '#player-controls > *:not(yt-player-interstitial-renderer)',
    'ytm-custom-control',
    'ytm-watch-player-controls',
    '.ytp-chrome-top',
    '.ytp-title-link',
    '.ytp-title-channel-logo',
    '.ytp-watermark',
    '.ytp-youtube-button',
    '.ytp-impression-link',
    '.ytp-watch-on-youtube-button',
    '.ytp-share-button',
    '.ytp-watch-later-button',
    '.ytp-copylink-button',
    '.ytp-ce-element',
    '.ytp-ce-shown',
    '.ytp-endscreen-content',
    '.ytp-modern-endscreen-content',
    '.ytp-fullscreen-grid',
    '.ytp-modern-videowall-still',
    '.ytp-pause-overlay',
    '[aria-label*="Chia sẻ"]',
    '[aria-label*="Xem sau"]',
    '[aria-label*="Sao chép liên kết"]',
    'a[href*="youtube.com"]',
  ]) {
    assert.ok(CLEAN_PLAYER_CSS.includes(selector), `Missing selector ${selector}`);
  }
});

test('injectCleanCssIntoEmbedHtml injects clean CSS at start of head and rewrites YouTube asset/API origins', () => {
  const rawHtml =
    '<!doctype html><html><head><title>YouTube</title><script src="https://www.youtube.com/s/player/abc/base.js"></script></head><body><script>var u="https://www.youtube.com/youtubei/v1/player";</script></body></html>';

  const out = injectCleanCssIntoEmbedHtml(rawHtml, 'https://example.run.app');
  assert.ok(out.includes(`<style id="${CLEAN_PLAYER_STYLE_ID}">`));
  assert.ok(out.indexOf(CLEAN_PLAYER_STYLE_ID) < out.indexOf('base.js'));
  assert.ok(out.includes('https://example.run.app/s/player/abc/base.js'));
  assert.ok(out.includes('https://example.run.app/youtubei/v1/player'));
});

test('extractWidgetApiUrl, patchIframeApiScript, and patchWidgetApiScript rewrite host and embed URLs cleanly', () => {
  const rawIframeApi =
    "var scriptUrl = 'https:\\/\\/www.youtube.com\\/s\\/player\\/b6fad11a\\/www-widgetapi.vflset\\/www-widgetapi.js';";
  assert.equal(
    extractWidgetApiUrl(rawIframeApi),
    'https://www.youtube.com/s/player/b6fad11a/www-widgetapi.vflset/www-widgetapi.js'
  );

  const patchedIframe = patchIframeApiScript(rawIframeApi, 'http://localhost:3000');
  assert.ok(patchedIframe.includes('http://localhost:3000/api/yt-clean/widgetapi.js'));

  const rawWidget =
    'var x = a.origin.replace("http://","https://").replace("http:","https:"); var e = "https://www.youtube.com/embed/" + id;';
  const patchedWidget = patchWidgetApiScript(rawWidget, 'http://localhost:3000');
  assert.equal(patchedWidget.includes('.replace("http://","https://")'), false);
  assert.ok(patchedWidget.includes('http://localhost:3000/embed/'));
});
