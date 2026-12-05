import type { CircleRecord } from '../types';

export interface SpaceHint {
  day?: string;
  area?: string;
  block?: string;
  space?: string;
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

  const blockSpaceRe = /(?:^|[\s「【『(\[])([A-Za-zぁ-んァ-ヶ])[-\s]?(\d{1,2}[abAB]{1,2})(?=[\s」】』)\],、。]|$)/;
  const m2 = text.match(blockSpaceRe);
  if (m2) {
    hint.block = m2[1];
    hint.space = m2[2].toLowerCase();
  }

  return hint;
}

export function suggestMatchingCircle(
  item: { screenName: string; authorName: string; hint: SpaceHint },
  existingCircles: CircleRecord[]
): string | null {
  const screenLower = item.screenName.toLowerCase();

  if (screenLower) {
    const byHandle = existingCircles.find((c) => {
      const urls = `${c.snsUrl} ${c.sourceUrl}`.toLowerCase();
      return urls.includes(`/${screenLower}`) || urls.includes(`@${screenLower}`);
    });
    if (byHandle) return byHandle.id;
  }

  if (item.hint.block && item.hint.space) {
    const blockLower = item.hint.block.toLowerCase();
    const spaceLower = item.hint.space.toLowerCase();
    const bySpace = existingCircles.find(
      (c) =>
        c.block.toLowerCase() === blockLower &&
        c.space.toLowerCase() === spaceLower &&
        (!item.hint.area || !c.area || c.area === item.hint.area)
    );
    if (bySpace) return bySpace.id;
  }

  const authorLower = item.authorName.trim().toLowerCase();
  if (authorLower.length >= 2) {
    const byName = existingCircles.find(
      (c) =>
        c.name.toLowerCase().includes(authorLower) ||
        (c.author && c.author.toLowerCase().includes(authorLower))
    );
    if (byName) return byName.id;
  }

  return null;
}
