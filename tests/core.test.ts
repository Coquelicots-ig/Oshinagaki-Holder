import test from 'node:test';
import assert from 'node:assert/strict';
import { toSafeHttpUrl } from '../src/utils/safeUrl.ts';
import {
  extractSnsInfo,
  extractSpaceHints,
  extractSpaceHintsFromSources,
  extractUrlsFromInput,
  isSupportedPostUrl,
  suggestMatchingCircle,
} from '../src/utils/urlImport.ts';
import { compareBySpace, formatSpaceLabel } from '../src/utils/spaceSort.ts';
import { buildCsvMergePlan, parseCsvRows, parseCirclesFromCsv } from '../src/utils/csvImport.ts';
import { validateManifest } from '../src/utils/backupManifest.ts';
import type { CircleRecord } from '../src/types.ts';

function makeCircle(overrides: Partial<CircleRecord> = {}): CircleRecord {
  return {
    id: 'c-1',
    eventId: 'ev-1',
    name: 'テストサークル',
    author: 'テスト作家',
    day: '1日目',
    area: '東',
    block: 'A',
    space: '01a',
    oshinagakiStatus: 'waiting',
    priority: 'medium',
    collected: false,
    budget: 1000,
    memo: '',
    sourceUrl: '',
    snsUrl: '',
    imageIds: [],
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

test('toSafeHttpUrl allows http/https and blocks dangerous schemes', () => {
  assert.equal(toSafeHttpUrl('https://x.com/example/status/123'), 'https://x.com/example/status/123');
  assert.equal(toSafeHttpUrl('http://example.com/a'), 'http://example.com/a');
  assert.equal(toSafeHttpUrl('javascript:alert(1)'), null);
  assert.equal(toSafeHttpUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(toSafeHttpUrl('   '), null);
  assert.equal(toSafeHttpUrl('not-a-url'), null);
});

test('extractSpaceHints and extractSpaceHintsFromSources parse tweet text and X display names', () => {
  const areas = ['東', '西', '南', '企業'];
  const days = ['1日目', '2日目'];

  const h1 = extractSpaceHints('2日目 東A-12aでお待ちしてます！', areas, days);
  assert.deepEqual(h1, { day: '2日目', area: '東', block: 'A', space: '12a' });

  // Space code only in X display name suffix (common creator pattern)
  const h2 = extractSpaceHintsFromSources(
    ['新刊お品書きです！よろしくお願いします！', 'あおい＠C109東あ05b'],
    areas,
    days
  );
  assert.equal(h2.area, '東');
  assert.equal(h2.block, 'あ');
  assert.equal(h2.space, '05b');

  // Single-hall event without area prefix
  const h3 = extractSpaceHintsFromSources(
    ['新刊あります', 'わかば@COMITIA158あ12b'],
    [],
    ['1日目']
  );
  assert.equal(h3.day, '1日目');
  assert.equal(h3.block, 'あ');
  assert.equal(h3.space, '12b');
});

test('extractUrlsFromInput splits comma-separated URLs and deduplicates', () => {
  const urls = extractUrlsFromInput(
    'https://x.com/a/status/1,https://x.com/b/status/2、https://x.com/a/status/1!'
  );
  assert.deepEqual(urls, ['https://x.com/a/status/1', 'https://x.com/b/status/2']);
});

test('suggestMatchingCircle uses exact handle/name matching to avoid false positives', () => {
  const circles = [
    makeCircle({ id: 'c-handle', snsUrl: 'https://x.com/aoi_illust', name: '茶房', block: 'B', space: '02b' }),
    makeCircle({ id: 'c-space', name: '別名', block: 'C', space: '10a', area: '東' }),
  ];

  // Prefix handle "aoi" must NOT match "aoi_illust"
  assert.equal(
    suggestMatchingCircle({ screenName: 'aoi', authorName: '', hint: {} }, circles),
    null
  );
  // Exact handle matches
  assert.equal(
    suggestMatchingCircle({ screenName: 'aoi_illust', authorName: '', hint: {} }, circles),
    'c-handle'
  );
  // Substring name "抹茶房＠東A01a" must NOT match "茶房"
  assert.equal(
    suggestMatchingCircle({ screenName: '', authorName: '抹茶房＠東A01a', hint: {} }, circles),
    null
  );
  // Exact base name after stripping ＠ suffix matches
  assert.equal(
    suggestMatchingCircle({ screenName: '', authorName: '茶房＠東B02b', hint: {} }, circles),
    'c-handle'
  );
  assert.equal(
    suggestMatchingCircle(
      { screenName: '', authorName: '', hint: { area: '東', block: 'C', space: '10a' } },
      circles
    ),
    'c-space'
  );
});

test('Bluesky post URLs are recognized and matched by profile handle', () => {
  assert.equal(
    isSupportedPostUrl('https://bsky.app/profile/alice.bsky.social/post/3k7abc123'),
    true
  );
  assert.equal(
    isSupportedPostUrl('https://x.com/alice/status/123456789'),
    true
  );
  assert.equal(isSupportedPostUrl('https://example.com/blog'), false);

  const circles = [
    makeCircle({ id: 'c-bsky', snsUrl: 'https://bsky.app/profile/alice.bsky.social' }),
  ];
  assert.equal(
    suggestMatchingCircle({ screenName: 'alice.bsky.social', authorName: '', hint: {} }, circles),
    'c-bsky'
  );
});

test('extractSnsInfo and suggestMatchingCircle ignore reserved X paths like /i/status', () => {
  assert.deepEqual(extractSnsInfo('https://x.com/i/status/123456'), { handle: '', snsUrl: '' });
  assert.deepEqual(extractSnsInfo('https://x.com/home'), { handle: '', snsUrl: '' });
  assert.deepEqual(extractSnsInfo('https://x.com/star_artist/status/999'), {
    handle: 'star_artist',
    snsUrl: 'https://x.com/star_artist',
  });

  const circles = [
    makeCircle({ id: 'c-reserved', sourceUrl: 'https://x.com/i/status/123456', snsUrl: '' }),
  ];
  assert.equal(
    suggestMatchingCircle({ screenName: 'i', authorName: '', hint: {} }, circles),
    null
  );
});

test('compareBySpace sorts numerically by day, area, block, and space number', () => {
  const c10 = makeCircle({ id: '10', area: '東', block: 'A', space: '10a' });
  const c2 = makeCircle({ id: '2', area: '東', block: 'A', space: '2a' });
  const cWest = makeCircle({ id: 'w', area: '西', block: 'A', space: '01a' });

  const sorted = [cWest, c10, c2].sort((a, b) => compareBySpace(a, b, ['東', '西', '南']));
  assert.deepEqual(
    sorted.map((c) => c.id),
    ['2', '10', 'w']
  );
  assert.equal(formatSpaceLabel(c10), '東A-10a');
});

test('parseCsvRows and parseCirclesFromCsv parse quoted fields and Comiket Web Catalog format', () => {
  const rows = parseCsvRows('サークル名,メモ\n"星屑,アトリエ","1行目\n2行目"');
  assert.equal(rows.length, 2);
  assert.equal(rows[1][0], '星屑,アトリエ');
  assert.equal(rows[1][1], '1行目\n2行目');

  const webCatalog = [
    'Header,ComicMarketCD-ROMCatalog,C109',
    'Circle,1,1,1,1,1,東,A,01,0,星屑アトリエ,ホシクズ,あおい,新刊あり,https://x.com/test,,1,備考,,,,a',
  ].join('\n');
  const parsed = parseCirclesFromCsv(webCatalog);
  assert.equal(parsed.format, 'webcatalog');
  assert.equal(parsed.circles.length, 1);
  assert.equal(parsed.circles[0].name, '星屑アトリエ');
  assert.equal(parsed.circles[0].area, '東');
  assert.equal(parsed.circles[0].space, '01a');
  assert.equal(parsed.circles[0].priority, 'high');
});

test('buildCsvMergePlan preserves user memo and images when merging existing circles', () => {
  const existing = [
    makeCircle({
      id: 'existing-1',
      name: '星屑アトリエ',
      area: '東',
      block: 'A',
      space: '01a',
      oshinagakiStatus: 'has_menu',
      collected: true,
      imageIds: ['img-1'],
      memo: '先着ノベルティ狙い！',
    }),
  ];
  const parsed = [
    {
      name: '星屑アトリエ',
      author: 'あおい',
      day: '1日目',
      area: '東',
      block: 'A',
      space: '01a',
      snsUrl: 'https://x.com/star',
      memo: 'CSV備考',
      budget: 0,
      priority: 'high' as const,
    },
  ];
  const plan = buildCsvMergePlan(parsed, existing, 'ev-1', 'webcatalog');
  assert.equal(plan.toInsert.length, 0);
  assert.equal(plan.toUpdate.length, 1);
  assert.equal(plan.toUpdate[0].memo, '先着ノベルティ狙い！\nCSV備考');
  assert.deepEqual(plan.toUpdate[0].imageIds, ['img-1']);
  assert.equal(plan.toUpdate[0].collected, true);
});

test('validateManifest rejects corrupted manifests and normalizes missing fields', () => {
  assert.throws(() => validateManifest(null, 'replace'));
  assert.throws(() => validateManifest({ version: 99, events: [], circles: [], images: [] }, 'replace'));
  assert.throws(() => validateManifest({ version: 2, events: [], circles: [], images: [] }, 'replace'));
  assert.throws(() =>
    validateManifest({ version: 2, events: [{ id: '' }], circles: [], images: [] }, 'merge')
  );
  assert.throws(() =>
    validateManifest(
      {
        version: 2,
        events: [{ id: 'ev-1', name: 'C109' }],
        circles: [],
        images: [{ id: 'img-1', circleId: 'c-1' }],
      },
      'merge'
    )
  );

  const valid = validateManifest(
    {
      version: 2,
      events: [{ id: 'ev-1', name: 'C109' }],
      circles: [{ id: 'c-1', eventId: 'ev-1' }],
      images: [{ id: 'img-1', circleId: 'c-1', eventId: 'ev-1' }],
    },
    'replace'
  );
  assert.deepEqual(valid.events[0].days, ['1日目']);
  assert.equal(valid.circles[0].name, '名称未設定');
  assert.deepEqual(valid.circles[0].imageIds, []);
  assert.equal(valid.circles[0].oshinagakiStatus, 'waiting');
  assert.equal(valid.images[0].mimeType, 'image/webp');
  assert.equal(valid.images[0].width, 0);
});
