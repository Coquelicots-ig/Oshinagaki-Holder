import { createId, db } from '../db';
import type { CircleRecord, OshinagakiImage } from '../types';
import { compressOshinagakiImage } from './imageCompress';

function renderDemoMenuCanvas(
  title: string,
  space: string,
  accent: string,
  items: { name: string; price: string }[]
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 1200;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      reject(new Error('No canvas'));
      return;
    }

    // Background
    ctx.fillStyle = '#fffdf9';
    ctx.fillRect(0, 0, 900, 1200);

    // Header band
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 900, 210);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(`お品書き  |  ${space}`, 54, 78);

    ctx.font = 'bold 58px sans-serif';
    ctx.fillText(title, 54, 158);

    // Items
    let y = 290;
    items.forEach((item, idx) => {
      ctx.fillStyle = idx === 0 ? '#fef3c7' : '#f1f5f9';
      ctx.fillRect(54, y - 48, 792, 130);

      ctx.fillStyle = accent;
      ctx.fillRect(54, y - 48, 14, 130);

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 38px sans-serif';
      ctx.fillText(item.name, 94, y + 12);

      ctx.fillStyle = '#334155';
      ctx.font = 'bold 34px sans-serif';
      ctx.fillText(item.price, 94, y + 60);

      y += 165;
    });

    // Footer note
    ctx.fillStyle = '#64748b';
    ctx.font = '26px sans-serif';
    ctx.fillText('※これは動作確認用のデモお品書き画像です', 54, 1140);

    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Blob failed'));
    }, 'image/png');
  });
}

export async function insertSampleData(eventId: string): Promise<void> {
  const now = Date.now();

  const demoMenus = [
    {
      name: '星屑アトリエ',
      author: 'あおい',
      day: '1日目',
      area: '東',
      block: 'A',
      space: '01a',
      priority: 'high' as const,
      assigneeType: 'self' as const,
      assigneeNote: '',
      budget: 2500,
      spent: 0,
      memo: '新刊セット最優先！先着ポストカードあり',
      sourceUrl: 'https://x.com/',
      snsUrl: 'https://x.com/',
      accent: '#4f46e5',
      items: [
        { name: '【新刊】フルカラーイラスト集 Vol.4', price: '¥1,500' },
        { name: '【新刊セット】アクスタ＋バッグ付き', price: '¥2,500' },
        { name: '【既刊】ラフスケッチ本', price: '¥500' },
      ],
    },
    {
      name: '深夜のハンダ付け部',
      author: 'くろがね',
      day: '1日目',
      area: '東',
      block: 'ク',
      space: '14b',
      priority: 'medium' as const,
      assigneeType: 'errand' as const,
      assigneeNote: '友人Aのおつかい（新刊1冊）',
      budget: 1200,
      spent: 0,
      memo: '技術書。午前中に売り切れやすい',
      sourceUrl: 'https://x.com/',
      snsUrl: 'https://x.com/',
      accent: '#0284c7',
      items: [
        { name: '【新刊】自作キーボード基板設計入門', price: '¥1,200' },
        { name: '【頒布】お試しキースイッチ袋', price: '¥300' },
      ],
    },
    {
      name: '月光喫茶室',
      author: 'しおり',
      day: '2日目',
      area: '西',
      block: 'め',
      space: '22a',
      priority: 'high' as const,
      assigneeType: 'self' as const,
      assigneeNote: '',
      budget: 1800,
      spent: 1800,
      collected: true,
      memo: '既刊も一緒に確保',
      sourceUrl: 'https://x.com/',
      snsUrl: 'https://x.com/',
      accent: '#db2777',
      items: [
        { name: '【新刊】喫茶店めぐりイラスト本', price: '¥1,000' },
        { name: '【既刊】冬の珈琲ガイド', price: '¥800' },
      ],
    },
  ];

  const circles: CircleRecord[] = [];
  const images: OshinagakiImage[] = [];

  for (let i = 0; i < demoMenus.length; i++) {
    const d = demoMenus[i];
    const circleId = createId();
    const imageId = createId();
    const rawBlob = await renderDemoMenuCanvas(
      d.name,
      `${d.area}${d.block}-${d.space}`,
      d.accent,
      d.items
    );
    const compressed = await compressOshinagakiImage(rawBlob);

    images.push({
      id: imageId,
      circleId,
      eventId,
      ...compressed,
      createdAt: now + i,
    });

    circles.push({
      id: circleId,
      eventId,
      name: d.name,
      author: d.author,
      day: d.day,
      area: d.area,
      block: d.block,
      space: d.space,
      oshinagakiStatus: 'has_menu',
      priority: d.priority,
      collected: Boolean(d.collected),
      assigneeType: d.assigneeType,
      assigneeNote: d.assigneeNote,
      budget: d.budget,
      spent: d.spent,
      memo: d.memo,
      sourceUrl: d.sourceUrl,
      snsUrl: d.snsUrl,
      imageIds: [imageId],
      createdAt: now + i,
      updatedAt: now + i,
    });
  }

  // Circle without oshinagaki yet ("waiting")
  circles.push({
    id: createId(),
    eventId,
    name: '未定のねこ工房',
    author: 'たま',
    day: '1日目',
    area: '東',
    block: 'B',
    space: '08a',
    oshinagakiStatus: 'waiting',
    priority: 'high',
    collected: false,
    assigneeType: 'self',
    assigneeNote: '',
    budget: 1000,
    spent: 0,
    memo: '前日夜にXでお品書きが出る予定',
    sourceUrl: '',
    snsUrl: 'https://x.com/',
    imageIds: [],
    createdAt: now + 10,
    updatedAt: now + 10,
  });

  // Circle that doesn't publish oshinagaki ("none")
  circles.push({
    id: createId(),
    eventId,
    name: '無配の隠れ家',
    author: 'れん',
    day: '2日目',
    area: '南',
    block: 'a',
    space: '05b',
    oshinagakiStatus: 'none',
    priority: 'low',
    collected: false,
    assigneeType: 'self',
    assigneeNote: '',
    budget: 500,
    spent: 0,
    memo: '毎回お品書きなし。現地でコピー本を確認',
    sourceUrl: '',
    snsUrl: '',
    imageIds: [],
    createdAt: now + 11,
    updatedAt: now + 11,
  });

  await db.transaction('rw', db.circles, db.images, async () => {
    await db.circles.bulkAdd(circles);
    await db.images.bulkAdd(images);
  });
}
