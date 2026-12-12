import type { CircleRecord } from '../types';

export interface SpaceHint {
  day?: string;
  area?: string;
  block?: string;
  space?: string;
}

export interface FetchedUrlItem {
  id: string;
  inputUrl: string;
  status: 'ok' | 'error';
  error?: string;
  sourceUrl: string;
  snsUrl: string;
  authorName: string;
  screenName: string;
  text: string;
  photoUrls: string[];
  hint: SpaceHint;
  suggestedCircleId: string | null;
}

const X_STATUS_RE =
  /https?:\/\/(?:www\.|mobile\.)?(?:x\.com|twitter\.com|fxtwitter\.com|vxtwitter\.com|fixupx\.com)\/([A-Za-z0-9_]+)\/status\/(\d+)/i;

const BSKY_POST_RE =
  /https?:\/\/(?:www\.)?bsky\.app\/profile\/([^/?#]+)\/post\/([A-Za-z0-9]+)/i;

const DIRECT_IMAGE_RE =
  /^https?:\/\/.+\.(?:png|jpe?g|webp|gif)(?:\?.*)?$/i;

const PBS_TWIMG_RE = /^https?:\/\/pbs\.twimg\.com\/media\/.+/i;

export function isSupportedPostUrl(url: string): boolean {
  const u = url.trim();
  return (
    X_STATUS_RE.test(u) ||
    BSKY_POST_RE.test(u) ||
    DIRECT_IMAGE_RE.test(u) ||
    PBS_TWIMG_RE.test(u)
  );
}

function toHalfWidth(str: string): string {
  return str
    .replace(/[Ａ-Ｚａ-ｚ０-９]/g, (ch) =>
      String.fromCharCode(ch.charCodeAt(0) - 0xfee0)
    )
    .replace(/[－ー―‐]/g, '-');
}

export function extractUrlsFromInput(raw: string): string[] {
  const matches = raw.match(/https?:\/\/[^\s"'<>）)］\]」』、。]+/g) ?? [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const m of matches) {
    const cleaned = m.replace(/[.,;:!?]+$/, '');
    if (!seen.has(cleaned)) {
      seen.add(cleaned);
      result.push(cleaned);
    }
  }
  return result;
}

export function extractSpaceHints(
  rawText: string,
  eventAreas: string[],
  eventDays: string[]
): SpaceHint {
  const text = toHalfWidth(rawText);
  const hint: SpaceHint = {};

  const dayMatch = text.match(/([1-4])日目/);
  if (dayMatch) {
    const candidate = `${dayMatch[1]}日目`;
    if (eventDays.includes(candidate)) {
      hint.day = candidate;
    }
  } else if (eventDays.length === 1) {
    hint.day = eventDays[0];
  }

  const areaCandidates = [
    ...eventAreas,
    '東1', '東2', '東3', '東4', '東5', '東6', '東7', '東8',
    '西1', '西2', '西3', '西4',
    '南1', '南2', '南3', '南4',
    '東', '西', '南',
  ]
    .filter((v, i, arr) => v && arr.indexOf(v) === i)
    .sort((a, b) => b.length - a.length);

  if (areaCandidates.length > 0) {
    const escapedAreas = areaCandidates.map((a) =>
      a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    );
    const areaSpaceRe = new RegExp(
      `(${escapedAreas.join('|')})\\s*([A-Za-zぁ-んァ-ヶ])[-\\s]?(\\d{1,2}[abAB]{1,2})`
    );
    const m = text.match(areaSpaceRe);
    if (m) {
      hint.area = m[1];
      hint.block = m[2];
      hint.space = m[3].toLowerCase();
      return hint;
    }
  }

  // Fallback: Block + Space without area (e.g., あ01a, A-12b, @A-12a, ＠あ01b, C109あ01b, 1日目A12a)
  const blockSpaceRe = /(?:^|[\s「【『(\[@＠|｜/／・,、。]|日目|[Cc]\d{2,3}|[Cc][Oo][Mm][Ii][Tt][Ii][Aa]\d+)([A-Za-zぁ-んァ-ヶ])[-\s]?(\d{1,2}[abAB]{1,2})(?=[\s」】』)\]|｜/／・,、。]|$)/;
  const m2 = text.match(blockSpaceRe);
  if (m2) {
    hint.block = m2[1];
    hint.space = m2[2].toLowerCase();
  }

  return hint;
}

export function extractSpaceHintsFromSources(
  sources: string[],
  eventAreas: string[],
  eventDays: string[]
): SpaceHint {
  const merged: SpaceHint = {};
  for (const src of sources) {
    if (!src) continue;
    const h = extractSpaceHints(src, eventAreas, eventDays);
    if (!merged.day && h.day) merged.day = h.day;
    if (!merged.area && h.area) merged.area = h.area;
    if (!merged.block && h.block) merged.block = h.block;
    if (!merged.space && h.space) merged.space = h.space;
    if (merged.area && merged.block && merged.space && merged.day) break;
  }
  return merged;
}

export function suggestMatchingCircle(
  item: Pick<FetchedUrlItem, 'screenName' | 'authorName' | 'hint'>,
  existingCircles: CircleRecord[]
): string | null {
  const screenLower = item.screenName.toLowerCase();

  if (screenLower) {
    const byHandle = existingCircles.find((c) => {
      const urls = `${c.snsUrl} ${c.sourceUrl}`.toLowerCase();
      return (
        urls.includes(`x.com/${screenLower}`) ||
        urls.includes(`twitter.com/${screenLower}`) ||
        urls.includes(`bsky.app/profile/${screenLower}`) ||
        urls.includes(`@${screenLower}`)
      );
    });
    if (byHandle) return byHandle.id;
  }

  if (item.hint.block && item.hint.space) {
    const targetBlock = item.hint.block.toLowerCase();
    const targetSpace = item.hint.space.toLowerCase();
    const bySpace = existingCircles.find((c) => {
      if (
        c.block.trim().toLowerCase() !== targetBlock ||
        c.space.trim().toLowerCase() !== targetSpace
      ) {
        return false;
      }
      if (
        item.hint.area &&
        c.area &&
        !c.area.startsWith(item.hint.area) &&
        !item.hint.area.startsWith(c.area)
      ) {
        return false;
      }
      if (item.hint.day && c.day && c.day !== item.hint.day) {
        return false;
      }
      return true;
    });
    if (bySpace) return bySpace.id;
  }

  const authorClean = item.authorName.trim().toLowerCase();
  if (authorClean.length >= 2) {
    const byName = existingCircles.find((c) => {
      const cName = c.name.trim().toLowerCase();
      const cAuthor = c.author.trim().toLowerCase();
      return (
        (cAuthor && (cAuthor === authorClean || authorClean.includes(cAuthor))) ||
        (cName && authorClean.includes(cName))
      );
    });
    if (byName) return byName.id;
  }

  return null;
}

interface FxTwitterPhoto {
  url?: string;
}

interface FxTwitterResponse {
  code?: number;
  message?: string;
  tweet?: {
    text?: string;
    author?: {
      name?: string;
      screen_name?: string;
    };
    media?: {
      photos?: FxTwitterPhoto[];
      all?: { type?: string; url?: string }[];
    };
  };
}

interface BlueskyImageView {
  fullsize?: string;
  thumb?: string;
}

interface BlueskyEmbedView {
  images?: BlueskyImageView[];
  media?: {
    images?: BlueskyImageView[];
  };
}

interface BlueskyThreadResponse {
  thread?: {
    post?: {
      author?: {
        handle?: string;
        displayName?: string;
      };
      record?: {
        text?: string;
      };
      embed?: BlueskyEmbedView;
    };
  };
}

async function fetchBlueskyPost(
  id: string,
  inputUrl: string,
  rawActor: string,
  rkey: string,
  eventAreas: string[],
  eventDays: string[],
  existingCircles: CircleRecord[]
): Promise<FetchedUrlItem> {
  try {
    let did = rawActor;
    if (!rawActor.startsWith('did:')) {
      const resolveRes = await fetch(
        `https://public.api.bsky.app/xrpc/com.atproto.identity.resolveHandle?handle=${encodeURIComponent(rawActor)}`,
        { signal: AbortSignal.timeout(10000) }
      );
      if (!resolveRes.ok) {
        return {
          id,
          inputUrl,
          status: 'error',
          error: `Blueskyアカウントを解決できませんでした（HTTP ${resolveRes.status}）`,
          sourceUrl: inputUrl,
          snsUrl: '',
          authorName: '',
          screenName: rawActor,
          text: '',
          photoUrls: [],
          hint: {},
          suggestedCircleId: null,
        };
      }
      const resolved = (await resolveRes.json()) as { did?: string };
      if (!resolved.did) {
        return {
          id,
          inputUrl,
          status: 'error',
          error: 'BlueskyアカウントIDを取得できませんでした。',
          sourceUrl: inputUrl,
          snsUrl: '',
          authorName: '',
          screenName: rawActor,
          text: '',
          photoUrls: [],
          hint: {},
          suggestedCircleId: null,
        };
      }
      did = resolved.did;
    }

    const atUri = `at://${did}/app.bsky.feed.post/${rkey}`;
    const threadRes = await fetch(
      `https://public.api.bsky.app/xrpc/app.bsky.feed.getPostThread?uri=${encodeURIComponent(atUri)}&depth=0`,
      { signal: AbortSignal.timeout(10000) }
    );
    if (!threadRes.ok) {
      return {
        id,
        inputUrl,
        status: 'error',
        error: `Blueskyポストを取得できませんでした（HTTP ${threadRes.status}）`,
        sourceUrl: inputUrl,
        snsUrl: '',
        authorName: '',
        screenName: rawActor,
        text: '',
        photoUrls: [],
        hint: {},
        suggestedCircleId: null,
      };
    }

    const data = (await threadRes.json()) as BlueskyThreadResponse;
    const post = data.thread?.post;
    if (!post) {
      return {
        id,
        inputUrl,
        status: 'error',
        error: 'Blueskyポストの内容を取得できませんでした。',
        sourceUrl: inputUrl,
        snsUrl: '',
        authorName: '',
        screenName: rawActor,
        text: '',
        photoUrls: [],
        hint: {},
        suggestedCircleId: null,
      };
    }

    const rawImages = post.embed?.images ?? post.embed?.media?.images ?? [];
    const photoUrls = rawImages
      .map((img) => img.fullsize || img.thumb)
      .filter((u): u is string => Boolean(u));

    const handle = post.author?.handle ?? rawActor;
    const authorName = post.author?.displayName || handle;
    const text = post.record?.text ?? '';
    const sourceUrl = `https://bsky.app/profile/${handle}/post/${rkey}`;
    const snsUrl = `https://bsky.app/profile/${handle}`;
    const hint = extractSpaceHintsFromSources([text, authorName], eventAreas, eventDays);

    if (photoUrls.length === 0) {
      return {
        id,
        inputUrl,
        status: 'error',
        error: 'このポストには画像が添付されていません。',
        sourceUrl,
        snsUrl,
        authorName,
        screenName: handle,
        text,
        photoUrls: [],
        hint,
        suggestedCircleId: null,
      };
    }

    const suggestedCircleId = suggestMatchingCircle(
      { screenName: handle, authorName, hint },
      existingCircles
    );

    return {
      id,
      inputUrl,
      status: 'ok',
      sourceUrl,
      snsUrl,
      authorName,
      screenName: handle,
      text,
      photoUrls,
      hint,
      suggestedCircleId,
    };
  } catch (err) {
    return {
      id,
      inputUrl,
      status: 'error',
      error:
        err instanceof Error
          ? `通信エラー: ${err.message}`
          : 'Blueskyポスト取得中に通信エラーが発生しました。',
      sourceUrl: inputUrl,
      snsUrl: '',
      authorName: '',
      screenName: rawActor,
      text: '',
      photoUrls: [],
      hint: {},
      suggestedCircleId: null,
    };
  }
}

export async function fetchOshinagakiFromUrl(
  inputUrl: string,
  eventAreas: string[],
  eventDays: string[],
  existingCircles: CircleRecord[]
): Promise<FetchedUrlItem> {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  if (DIRECT_IMAGE_RE.test(inputUrl) || PBS_TWIMG_RE.test(inputUrl)) {
    return {
      id,
      inputUrl,
      status: 'ok',
      sourceUrl: inputUrl,
      snsUrl: '',
      authorName: '画像URLから登録',
      screenName: '',
      text: '',
      photoUrls: [inputUrl],
      hint: eventDays.length === 1 ? { day: eventDays[0] } : {},
      suggestedCircleId: null,
    };
  }

  // Case 2: Bluesky post URL via official public AppView API
  const bskyMatch = inputUrl.match(BSKY_POST_RE);
  if (bskyMatch) {
    return fetchBlueskyPost(
      id,
      inputUrl,
      bskyMatch[1],
      bskyMatch[2],
      eventAreas,
      eventDays,
      existingCircles
    );
  }

  // Case 3: X / Twitter status URL via FxTwitter API
  const xMatch = inputUrl.match(X_STATUS_RE);
  if (!xMatch) {
    return {
      id,
      inputUrl,
      status: 'error',
      error: 'X・BlueskyのポストURLまたは画像直リンク以外は非対応です。',
      sourceUrl: inputUrl,
      snsUrl: '',
      authorName: '',
      screenName: '',
      text: '',
      photoUrls: [],
      hint: {},
      suggestedCircleId: null,
    };
  }

  const [, rawUser, tweetId] = xMatch;
  const apiUrl = `https://api.fxtwitter.com/${rawUser}/status/${tweetId}`;

  try {
    const res = await fetch(apiUrl, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) {
      return {
        id,
        inputUrl,
        status: 'error',
        error: `ポストを取得できませんでした（HTTP ${res.status} / 非公開・削除済の可能性）`,
        sourceUrl: inputUrl,
        snsUrl: '',
        authorName: '',
        screenName: rawUser,
        text: '',
        photoUrls: [],
        hint: {},
        suggestedCircleId: null,
      };
    }

    const data = (await res.json()) as FxTwitterResponse;
    const tweet = data.tweet;
    if (!tweet) {
      return {
        id,
        inputUrl,
        status: 'error',
        error: 'ポストの内容を取得できませんでした。',
        sourceUrl: inputUrl,
        snsUrl: '',
        authorName: '',
        screenName: rawUser,
        text: '',
        photoUrls: [],
        hint: {},
        suggestedCircleId: null,
      };
    }

    const photosFromPhotos = (tweet.media?.photos ?? [])
      .map((p) => p.url)
      .filter((u): u is string => Boolean(u));
    const photosFromAll = (tweet.media?.all ?? [])
      .filter((m) => m.type === 'photo' && m.url)
      .map((m) => m.url!);
    const photoUrls = photosFromPhotos.length > 0 ? photosFromPhotos : photosFromAll;

    const screenName = tweet.author?.screen_name ?? rawUser;
    const authorName = tweet.author?.name ?? screenName;
    const text = tweet.text ?? '';
    const sourceUrl = `https://x.com/${screenName}/status/${tweetId}`;
    const snsUrl = `https://x.com/${screenName}`;
    // Check both tweet text and X display name (many creators put space code at end of handle name)
    const hint = extractSpaceHintsFromSources([text, authorName], eventAreas, eventDays);

    if (photoUrls.length === 0) {
      return {
        id,
        inputUrl,
        status: 'error',
        error: 'このポストには画像が添付されていません。',
        sourceUrl,
        snsUrl,
        authorName,
        screenName,
        text,
        photoUrls: [],
        hint,
        suggestedCircleId: null,
      };
    }

    const suggestedCircleId = suggestMatchingCircle(
      { screenName, authorName, hint },
      existingCircles
    );

    return {
      id,
      inputUrl,
      status: 'ok',
      sourceUrl,
      snsUrl,
      authorName,
      screenName,
      text,
      photoUrls,
      hint,
      suggestedCircleId,
    };
  } catch (err) {
    return {
      id,
      inputUrl,
      status: 'error',
      error:
        err instanceof Error
          ? `通信エラー: ${err.message}`
          : 'ポスト取得中に通信エラーが発生しました。',
      sourceUrl: inputUrl,
      snsUrl: '',
      authorName: '',
      screenName: rawUser,
      text: '',
      photoUrls: [],
      hint: {},
      suggestedCircleId: null,
    };
  }
}

export async function downloadImageBlob(url: string): Promise<Blob> {
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) {
    throw new Error(`画像のダウンロードに失敗しました (HTTP ${res.status})`);
  }
  return res.blob();
}
