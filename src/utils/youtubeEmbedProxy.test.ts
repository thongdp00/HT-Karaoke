import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeTimelineMarkers,
  extractWidgetApiUrl,
  findActiveSponsorSegment,
  getSponsorCategoryMeta,
  injectTizenTubeIntoEmbedHtml,
  isBlockedAdOrTrackingUrl,
  isUnwantedIframeSrc,
  parseSponsorBlockSegments,
  patchIframeApiScript,
  patchWidgetApiScript,
  stripYouTubeAdAndSuggestionPayloads,
  TIZENTUBE_RUNTIME_ID,
  TIZENTUBE_STYLE_ID,
} from './youtubeEmbedProxy';

test('stripYouTubeAdAndSuggestionPayloads strips ads, suggestions, and cover thumbnails while keeping streamingData', () => {
  const payload = {
    playabilityStatus: { status: 'OK' },
    adPlacements: [{ adPlacementRenderer: {} }],
    playerAds: [{ playerLegacyDesktopWatchAdsRenderer: {} }],
    adSlots: [{ id: 'slot1' }],
    endscreen: { endscreenRenderer: { elements: [] } },
    videoDetails: {
      videoId: 'kJQP7kiw5Fk',
      title: 'Test Track',
      thumbnail: { thumbnails: [{ url: 'https://i.ytimg.com/cover.jpg' }] },
    },
    contents: {
      twoColumnWatchNextResults: {
        secondaryResults: { results: [{ compactVideoRenderer: { videoId: 'bad' } }] },
      },
    },
    streamingData: {
      formats: [{ itag: 18, url: 'https://example.com/stream.mp4' }],
    },
  };

  const cleaned = stripYouTubeAdAndSuggestionPayloads(structuredClone(payload));

  assert.equal('adPlacements' in cleaned, false);
  assert.equal('playerAds' in cleaned, false);
  assert.equal('adSlots' in cleaned, false);
  assert.equal('endscreen' in cleaned, false);
  assert.equal('thumbnail' in cleaned.videoDetails, false);
  assert.equal('secondaryResults' in cleaned.contents.twoColumnWatchNextResults, false);
  assert.equal(cleaned.playabilityStatus.status, 'OK');
  assert.equal(cleaned.streamingData.formats[0].itag, 18);
});

test('injectTizenTubeIntoEmbedHtml injects pre-paint CSS & runtime at head start and removes inline cover/ad/endscreen data', () => {
  const rawHtml =
    '<!doctype html><html><head><title>Player</title><script src="https://www.youtube.com/s/player/abc/base.js"></script></head><body><script>var x={"adPlacements":[{"adPlacementRenderer":{"config":{"adTimeOffset":{"offsetStartMilliseconds":"0"}}}}],"endscreen":{"endscreenRenderer":{"elements":[]}},"cardCollectionRenderer":{"cards":[]},"relatedVideos":{"items":[]},"cuedThumbnailOverlay":{"thumbnailOverlayRenderer":{"thumbnail":{"thumbnails":[{"url":"https://i.ytimg.com/cover.jpg"}]}}},"youtubei":"https://www.youtube.com/youtubei/v1/player"};</script></body></html>';

  const patched = injectTizenTubeIntoEmbedHtml(rawHtml, 'http://localhost:3000');

  assert.ok(patched.includes(`id="${TIZENTUBE_STYLE_ID}"`));
  assert.ok(patched.includes(`id="${TIZENTUBE_RUNTIME_ID}"`));
  assert.ok(patched.indexOf(TIZENTUBE_STYLE_ID) < patched.indexOf('base.js'));
  assert.ok(patched.includes('http://localhost:3000/s/player/abc/base.js'));
  assert.ok(patched.includes('http://localhost:3000/youtubei/v1/player'));
  assert.ok(patched.includes('#player-controls > *:not(yt-player-interstitial-renderer)'));
  assert.ok(patched.includes('ytm-custom-control'));
  assert.ok(patched.includes('.ytp-fullscreen-grid'));
  assert.ok(patched.includes('.ytp-modern-videowall-still'));
  assert.ok(patched.includes('.ytp-copylink-button'));
  assert.ok(patched.includes('.ytp-watch-on-youtube-button'));
  assert.ok(patched.includes('shadowRoot'));
  assert.equal(patched.includes('"adPlacements"'), false);
  assert.equal(patched.includes('"endscreen"'), false);
  assert.equal(patched.includes('"cardCollectionRenderer"'), false);
  assert.equal(patched.includes('"relatedVideos"'), false);
  assert.equal(patched.includes('"cuedThumbnailOverlay"'), false);
  const scriptMatch = patched.match(/var x=([\s\S]*?);<\/script>/);
  assert.ok(scriptMatch);
  const parsed = JSON.parse(scriptMatch![1]);
  assert.equal(parsed.youtubei, 'http://localhost:3000/youtubei/v1/player');
});

test('extractWidgetApiUrl and patchIframeApiScript handle escaped slashes in iframe_api', () => {
  const rawIframeApi =
    "var scriptUrl = 'https:\\/\\/www.youtube.com\\/s\\/player\\/b6fad11a\\/www-widgetapi.vflset\\/www-widgetapi.js'; var YTConfig={'host':'https://www.youtube.com'};";
  assert.equal(
    extractWidgetApiUrl(rawIframeApi),
    'https://www.youtube.com/s/player/b6fad11a/www-widgetapi.vflset/www-widgetapi.js'
  );
  const patched = patchIframeApiScript(rawIframeApi, 'http://localhost:3000');
  assert.ok(patched.includes('http://localhost:3000/api/tizentube/widgetapi.js'));
  assert.ok(patched.includes("'host':'http://localhost:3000'"));
});

test('patchWidgetApiScript preserves http localhost origin and rewrites embed URL', () => {
  const rawJs =
    'var h = a.origin.replace("http://","https://").replace("http:","https:"); var host = "https://www.youtube.com"; var u = "https://www.youtube.com/embed/" + id;';
  const patched = patchWidgetApiScript(rawJs, 'http://localhost:3000');

  assert.equal(patched.includes('.replace("http://","https://")'), false);
  assert.equal(patched.includes('.replace("http:","https:")'), false);
  assert.ok(patched.includes('"http://localhost:3000"'));
  assert.ok(patched.includes('http://localhost:3000/embed/'));
});

test('URL and iframe blockers classify ad, tracking, and trending URLs accurately', () => {
  assert.equal(isBlockedAdOrTrackingUrl('https://www.youtube.com/pagead/viewthroughconversion/123'), true);
  assert.equal(isBlockedAdOrTrackingUrl('https://googleads.g.doubleclick.net/pagead/id'), true);
  assert.equal(isBlockedAdOrTrackingUrl('http://www.youtube.com/api/stats/qoe?docid=kJQP7kiw5Fk'), true);
  assert.equal(isBlockedAdOrTrackingUrl('https://www.youtube.com/youtubei/v1/player'), false);

  assert.equal(isUnwantedIframeSrc('https://www.youtube.com/feed/trending'), true);
  assert.equal(isUnwantedIframeSrc('https://tpc.googlesyndication.com/safeframe/1'), true);
  assert.equal(isUnwantedIframeSrc('http://localhost:3000/embed/kJQP7kiw5Fk'), false);
});

test('SponsorBlock parser, timeline markers, and active segment matcher work for sponsor/intro/outro/music_offtopic', () => {
  const segments = parseSponsorBlockSegments([
    { UUID: 'u1', category: 'intro', segment: [0, 12] },
    { UUID: 'u2', category: 'music_offtopic', segment: [45, 65] },
    { UUID: 'bad', category: 'sponsor', segment: [30, 30.1] },
    { UUID: 'u3', category: 'outro', segment: [180, 200] },
  ]);

  assert.equal(segments.length, 3);
  assert.equal(getSponsorCategoryMeta('music_offtopic').label, 'Nói ngoài bài hát');
  assert.equal(getSponsorCategoryMeta('intro').label, 'Mở đầu');

  const markers = computeTimelineMarkers(segments, 200);
  assert.equal(markers.length, 3);
  assert.equal(markers[0].leftPct, 0);
  assert.equal(markers[0].widthPct, 6);
  assert.equal(markers[1].leftPct, 22.5);
  assert.equal(markers[1].widthPct, 10);

  const skipped = new Set<string>();
  const hitIntro = findActiveSponsorSegment(segments, 3.2, skipped);
  assert.equal(hitIntro?.UUID, 'u1');

  skipped.add('u1');
  assert.equal(findActiveSponsorSegment(segments, 5.0, skipped), null);
  assert.equal(findActiveSponsorSegment(segments, 50, skipped)?.UUID, 'u2');
});
