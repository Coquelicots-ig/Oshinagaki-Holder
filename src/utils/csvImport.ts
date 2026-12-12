import type { CircleRecord, Priority } from '../types';
import { createId } from './id.ts';

export interface ParsedCsvCircle {
  name: string;
  author: string;
  day: string;
  area: string;
  block: string;
  space: string;
  snsUrl: string;
  memo: string;
  budget: number;
  priority: Priority;
}

/**
 * Decodes ArrayBuffer trying UTF-8 (strict) first, falling back to Shift-JIS
 * (standard encoding for Comiket Web Catalog CSV exports).
 */
export function decodeCsvBuffer(buffer: ArrayBuffer): string {
  try {
    const utf8 = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    return utf8.replace(/^\uFEFF/, '');
  } catch {
    return new TextDecoder('shift-jis').decode(buffer);
  }
}

/**
 * Minimal RFC-4180 compliant CSV parser (handles quoted fields and embedded newlines).
 */
export function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\r') {
        if (text[i + 1] === '\n') i++;
        row.push(field);
        if (row.some((cell) => cell.trim() !== '')) rows.push(row);
        row = [];
        field = '';
      } else if (ch === '\n') {
        row.push(field);
        if (row.some((cell) => cell.trim() !== '')) rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }
  row.push(field);
  if (row.some((cell) => cell.trim() !== '')) rows.push(row);
  return rows;
}

function normalizeArea(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  if (s.includes('東')) return '東';
  if (s.includes('西')) return '西';
  if (s.includes('南')) return '南';
  if (s.includes('企業')) return '企業';
  return s;
}

function normalizeDay(raw: string): string {
  const s = raw.trim();
  if (!s) return '1日目';
  if (s === '1' || s === '土' || s === '土曜日') return '1日目';
  if (s === '2' || s === '日' || s === '日曜日') return '2日目';
  if (s === '3' || s === '月' || s === '月曜日') return '3日目';
  if (s === '4') return '4日目';
  return s;
}

function colorToPriority(colorCode: string): Priority {
  const code = colorCode.trim();
  // Comiket Web Catalog: 1 (orange/red) / 2 (pink) often highest priority
  if (code === '1' || code === '2') return 'high';
  if (code === '6' || code === '7' || code === '8' || code === '9') return 'low';
  return 'medium';
}

function parseWebCatalogSpace(spaceCol: string, abCol?: string): string {
  const base = spaceCol.trim();
  if (!base) return '';
  if (/[abAB]$/.test(base)) return base;
  const ab = (abCol ?? '').trim().toLowerCase();
  if (ab === '0' || ab === 'a') return `${base}a`;
  if (ab === '1' || ab === 'b') return `${base}b`;
  if (ab === 'ab') return `${base}ab`;
  return base;
}

/**
 * Parses either Comiket Web Catalog CSV (Circle.ms format) or a generic header CSV.
 */
export function parseCirclesFromCsv(text: string): {
  format: 'webcatalog' | 'generic';
  circles: ParsedCsvCircle[];
} {
  const rows = parseCsvRows(text);
  if (rows.length === 0) return { format: 'generic', circles: [] };

  const isWebCatalog = rows.some(
    (r) => r[0]?.trim() === 'Circle' || r[0]?.trim() === 'Header'
  );

  if (isWebCatalog) {
    const circles: ParsedCsvCircle[] = [];
    for (const r of rows) {
      if (r[0]?.trim() !== 'Circle') continue;
      const name = (r[10] ?? '').trim();
      if (!name) continue;
      const author = (r[12] ?? '').trim();
      const day = normalizeDay(r[5] ?? '');
      const area = normalizeArea(r[6] ?? '');
      const block = (r[7] ?? '').trim();
      const space = parseWebCatalogSpace(r[8] ?? '', r[21]);
      const snsUrl = (r[14] || r[15] || '').trim();
      const memo = [r[13], r[17]]
        .map((v) => (v ?? '').trim())
        .filter(Boolean)
        .join('\n');
      const priority = colorToPriority(r[2] ?? '');

      circles.push({
        name,
        author,
        day,
        area,
        block,
        space,
        snsUrl,
        memo,
        budget: 0,
        priority,
      });
    }
    return { format: 'webcatalog', circles };
  }

  // Generic CSV with header row
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const findCol = (candidates: string[]) =>
    header.findIndex((h) => candidates.some((c) => h.includes(c)));

  const idxName = findCol(['サークル', 'circle', 'name', '名前']);
  const idxAuthor = findCol(['作家', '執筆', 'author', 'ペンネーム']);
  const idxDay = findCol(['日', 'day']);
  const idxArea = findCol(['地区', 'ホール', 'area', 'hall']);
  const idxBlock = findCol(['ブロック', 'block']);
  const idxSpace = findCol(['スペース', '配置', 'space', '番号']);
  const idxUrl = findCol(['url', 'x', 'twitter', 'pixiv', 'リンク']);
  const idxMemo = findCol(['メモ', '備考', 'memo', 'note']);
  const idxBudget = findCol(['予算', 'budget', '金額']);

  const startRow = idxName >= 0 ? 1 : 0;
  const circles: ParsedCsvCircle[] = [];

  for (let i = startRow; i < rows.length; i++) {
    const r = rows[i];
    const name = (r[idxName >= 0 ? idxName : 0] ?? '').trim();
    if (!name) continue;

    const rawBudget = idxBudget >= 0 ? (r[idxBudget] ?? '').replace(/[^\d]/g, '') : '';
    circles.push({
      name,
      author: idxAuthor >= 0 ? (r[idxAuthor] ?? '').trim() : '',
      day: idxDay >= 0 ? normalizeDay(r[idxDay] ?? '') : '1日目',
      area: idxArea >= 0 ? (r[idxArea] ?? '').trim() : '',
      block: idxBlock >= 0 ? (r[idxBlock] ?? '').trim() : '',
      space: idxSpace >= 0 ? (r[idxSpace] ?? '').trim() : '',
      snsUrl: idxUrl >= 0 ? (r[idxUrl] ?? '').trim() : '',
      memo: idxMemo >= 0 ? (r[idxMemo] ?? '').trim() : '',
      budget: rawBudget ? parseInt(rawBudget, 10) : 0,
      priority: 'medium',
    });
  }

  return { format: 'generic', circles };
}

export function buildCircleRecordsFromCsv(
  parsed: ParsedCsvCircle[],
  eventId: string
): CircleRecord[] {
  const now = Date.now();
  return parsed.map((p, idx) => ({
    id: createId(),
    eventId,
    name: p.name,
    author: p.author,
    day: p.day,
    area: p.area,
    block: p.block,
    space: p.space,
    oshinagakiStatus: 'waiting',
    priority: p.priority,
    collected: false,
    assigneeType: 'self',
    assigneeNote: '',
    budget: p.budget,
    spent: 0,
    memo: p.memo,
    sourceUrl: '',
    snsUrl: p.snsUrl,
    imageIds: [],
    createdAt: now + idx,
    updatedAt: now + idx,
  }));
}

function normKey(s: string): string {
  return s
    .trim()
    .replace(/[Ａ-Ｚａ-ｚ０-９]/g, (ch) =>
      String.fromCharCode(ch.charCodeAt(0) - 0xfee0)
    )
    .toLowerCase();
}

export interface CsvMergePlan {
  toInsert: CircleRecord[];
  toUpdate: CircleRecord[];
}

/**
 * Matches parsed CSV rows against existing circles in the same event.
 * Preserves existing images, oshinagakiStatus, collected, spent, assignee, and sourceUrl
 * while updating metadata (space, name, author, snsUrl, memo, budget) from CSV.
 */
export function buildCsvMergePlan(
  parsed: ParsedCsvCircle[],
  existingCircles: CircleRecord[],
  eventId: string,
  format: 'webcatalog' | 'generic'
): CsvMergePlan {
  const now = Date.now();
  const toInsert: CircleRecord[] = [];
  const toUpdate: CircleRecord[] = [];
  const matchedIds = new Set<string>();

  for (let idx = 0; idx < parsed.length; idx++) {
    const p = parsed[idx];
    const pBlock = normKey(p.block);
    const pSpace = normKey(p.space);
    const pArea = normKey(p.area);
    const pName = normKey(p.name);

    let match: CircleRecord | undefined;

    // 1. Match by space (block + space + optional area/day)
    if (pBlock && pSpace) {
      match = existingCircles.find((c) => {
        if (matchedIds.has(c.id)) return false;
        if (normKey(c.block) !== pBlock || normKey(c.space) !== pSpace) return false;
        if (pArea && c.area && normKey(c.area) !== pArea) return false;
        if (p.day && c.day && c.day !== p.day) return false;
        return true;
      });
    }

    // 2. Fallback: Match by exact normalized circle name
    if (!match && pName) {
      match = existingCircles.find((c) => {
        if (matchedIds.has(c.id)) return false;
        if (normKey(c.name) !== pName) return false;
        if (p.day && c.day && c.day !== p.day) return false;
        return true;
      });
    }

    if (match) {
      matchedIds.add(match.id);
      const mergedMemo = !match.memo
        ? p.memo
        : !p.memo || match.memo.includes(p.memo)
          ? match.memo
          : `${match.memo}\n${p.memo}`;
      toUpdate.push({
        ...match,
        name: p.name || match.name,
        author: p.author || match.author,
        day: p.day || match.day,
        area: p.area || match.area,
        block: p.block || match.block,
        space: p.space || match.space,
        snsUrl: p.snsUrl || match.snsUrl,
        memo: mergedMemo,
        budget: p.budget > 0 ? p.budget : match.budget,
        priority: format === 'webcatalog' ? p.priority : match.priority,
        updatedAt: now + idx,
      });
    } else {
      toInsert.push({
        id: createId(),
        eventId,
        name: p.name,
        author: p.author,
        day: p.day,
        area: p.area,
        block: p.block,
        space: p.space,
        oshinagakiStatus: 'waiting',
        priority: p.priority,
        collected: false,
        assigneeType: 'self',
        assigneeNote: '',
        budget: p.budget,
        spent: 0,
        memo: p.memo,
        sourceUrl: '',
        snsUrl: p.snsUrl,
        imageIds: [],
        createdAt: now + idx,
        updatedAt: now + idx,
      });
    }
  }

  return { toInsert, toUpdate };
}
