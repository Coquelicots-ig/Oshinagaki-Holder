import type { CircleRecord, Priority } from '../types';

const DEFAULT_AREA_ORDER: Record<string, number> = {
  東: 1,
  西: 2,
  南: 3,
  企業: 4,
};

const PRIORITY_ORDER: Record<Priority, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

export function formatSpaceLabel(circle: Pick<CircleRecord, 'area' | 'block' | 'space'>): string {
  const parts = [circle.area, circle.block, circle.space].filter(Boolean);
  if (parts.length === 0) return '配置未定';
  if (circle.area && circle.block && circle.space) {
    const sep = /\d$/.test(circle.area) ? ' ' : '';
    return `${circle.area}${sep}${circle.block}-${circle.space}`;
  }
  if (circle.block && circle.space) {
    return `${circle.block}-${circle.space}`;
  }
  return parts.join(' ');
}

function extractDayNumber(day: string): number {
  const match = day.match(/(\d+)/);
  return match ? parseInt(match[1], 10) : 99;
}

function parseSpaceNumber(space: string): [number, string] {
  const match = space.trim().match(/^(\d+)(.*)$/);
  if (!match) return [9999, space];
  return [parseInt(match[1], 10), match[2].toLowerCase()];
}

function compareAreas(a: string, b: string, eventAreas?: string[]): number {
  if (a === b) return 0;
  if (!a) return 1;
  if (!b) return -1;

  if (eventAreas && eventAreas.length > 0) {
    const idxA = eventAreas.indexOf(a);
    const idxB = eventAreas.indexOf(b);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
  }

  const defA = DEFAULT_AREA_ORDER[a];
  const defB = DEFAULT_AREA_ORDER[b];
  if (defA !== undefined && defB !== undefined) return defA - defB;
  if (defA !== undefined) return -1;
  if (defB !== undefined) return 1;

  return a.localeCompare(b, 'ja', { numeric: true });
}

export function compareBySpace(
  a: CircleRecord,
  b: CircleRecord,
  eventAreas?: string[]
): number {
  const dayDiff = extractDayNumber(a.day) - extractDayNumber(b.day);
  if (dayDiff !== 0) return dayDiff;

  const areaDiff = compareAreas(a.area, b.area, eventAreas);
  if (areaDiff !== 0) return areaDiff;

  const blockDiff = a.block.localeCompare(b.block, 'ja', { numeric: true });
  if (blockDiff !== 0) return blockDiff;

  const [numA, sufA] = parseSpaceNumber(a.space);
  const [numB, sufB] = parseSpaceNumber(b.space);
  if (numA !== numB) return numA - numB;

  const sufDiff = sufA.localeCompare(sufB, 'ja');
  if (sufDiff !== 0) return sufDiff;

  return a.name.localeCompare(b.name, 'ja');
}

export function compareByPriority(
  a: CircleRecord,
  b: CircleRecord,
  eventAreas?: string[]
): number {
  const pDiff = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
  if (pDiff !== 0) return pDiff;
  return compareBySpace(a, b, eventAreas);
}
