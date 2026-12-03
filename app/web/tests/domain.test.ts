import { describe, expect, it } from 'vitest';
import {
  type DocumentRecord,
  collectFolders,
  filterDocuments,
} from '../src/entities/document/model';
import {
  DOCUMENT_TEMPLATES,
  findBlockPlaceholders,
  interpolateTemplateText,
} from '../src/entities/template/model';
import {
  computeHomography,
  detectDocumentCornersFromRgba,
  quadArea,
} from '../src/shared/adapters/scanner/algorithms';
import { HistoryStack } from '../src/shared/lib/history';
import { pdfEngine } from '../src/shared/adapters/pdf/pdfEngine';

describe('HistoryStack (CA-4: Undo & Redo)', () => {
  it('supports undo, redo, branch clearing, and merge window', () => {
    const h = new HistoryStack<number>(10, 500);
    h.push(1, { now: 1000 });
    h.push(2, { now: 2000 });
    expect(h.canUndo()).toBe(true);
    expect(h.canRedo()).toBe(false);

    expect(h.undo(3)).toBe(2);
    expect(h.canRedo()).toBe(true);
    expect(h.undo(2)).toBe(1);
    expect(h.undo(1)).toBeNull();

    expect(h.redo(1)).toBe(2);
    expect(h.redo(2)).toBe(3);
    expect(h.redo(3)).toBeNull();

    // Merge within window keeps original snapshot
    h.push(10, { merge: true, now: 5000 });
    h.push(11, { merge: true, now: 5200 });
    expect(h.undo(12)).toBe(10);
  });
});

describe('Document filtering, folders, and favorites', () => {
  const docs: DocumentRecord[] = [
    {
      id: '1',
      owner: 'u1',
      name: 'Contrato alquiler',
      kind: 'signed',
      pages: 2,
      blobId: 'b1',
      thumb: '',
      size: 1000,
      favorite: false,
      folder: 'Personal',
      createdAt: 100,
      updatedAt: 200,
    },
    {
      id: '2',
      owner: 'u1',
      name: 'DNI protegido',
      kind: 'scan',
      pages: 1,
      blobId: 'b2',
      thumb: '',
      size: 500,
      favorite: true,
      folder: 'Trámites',
      createdAt: 100,
      updatedAt: 150,
    },
  ];

  it('pins favorites first in all view and filters by folder & favorites', () => {
    const all = filterDocuments(docs, { filter: 'all', folder: null, query: '' });
    expect(all[0]?.id).toBe('2');

    const favs = filterDocuments(docs, { filter: 'favorites', folder: null, query: '' });
    expect(favs).toHaveLength(1);
    expect(favs[0]?.id).toBe('2');

    const byFolder = filterDocuments(docs, { filter: 'all', folder: 'Personal', query: '' });
    expect(byFolder).toHaveLength(1);
    expect(byFolder[0]?.id).toBe('1');

    expect(collectFolders(docs)).toContain('Trámites');
  });
});

describe('Templates interpolation and placeholder navigation', () => {
  it('interpolates user profile and detects bracket placeholders', () => {
    const text = interpolateTemplateText(
      'Yo, {nombre}, con DNI {dni}, en {ciudad} a {fecha} para [motivo].',
      { name: 'Ana Ruiz', dni: '12345678A', city: 'Castellón', company: 'Holu' },
      '30 de noviembre de 2026',
    );
    expect(text).toContain('Ana Ruiz');
    expect(text).toContain('12345678A');
    expect(text).toContain('Castellón');
    expect(text).toContain('30 de noviembre de 2026');

    const hits = findBlockPlaceholders([{ id: 'b1', type: 'para', text }]);
    expect(hits).toHaveLength(1);
    expect(text.slice(hits[0]!.start, hits[0]!.end)).toBe('[motivo]');
    expect(DOCUMENT_TEMPLATES.length).toBe(7);
  });
});

describe('Scanner pure geometry & border detection (CA-3)', () => {
  it('computes unit quad area and identity homography', () => {
    const unit = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ];
    expect(quadArea(unit)).toBeCloseTo(1, 5);
    const H = computeHomography(unit, unit);
    expect(H[0]).toBeCloseTo(1, 5);
    expect(H[4]).toBeCloseTo(1, 5);
    expect(H[6]).toBeCloseTo(0, 5);
  });

  it('detects a white sheet on a dark background', () => {
    const w = 80;
    const h = 100;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const inside = x >= 15 && x <= 65 && y >= 15 && y <= 85;
        const v = inside ? 245 : 25;
        const i = (y * w + x) * 4;
        rgba[i] = v;
        rgba[i + 1] = v;
        rgba[i + 2] = v;
        rgba[i + 3] = 255;
      }
    }
    const res = detectDocumentCornersFromRgba(rgba, w, h);
    expect(res.found).toBe(true);
    expect(res.corners[0].x).toBeGreaterThan(0.1);
    expect(res.corners[2].x).toBeLessThan(0.9);
  });
});

describe('PDF document builder (multiline & embedded signature)', () => {
  it('builds a valid PDF with multiline text and PNG signature data URL', async () => {
    const tinyPng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const bytes = await pdfEngine.buildDocument(
      [
        { id: '1', type: 'title', text: 'AUTORIZACIÓN', align: 'center' },
        { id: '2', type: 'para', text: 'Primera línea.\n\nSegunda línea con acentos: áéíóúñ.' },
        { id: '3', type: 'sign', text: 'Fdo.: Persona de prueba', sigId: 'sig1', align: 'left' },
      ],
      {
        title: 'Autorización',
        sigs: {
          sig1: {
            id: 'sig1',
            owner: 'u1',
            kind: 'firma',
            label: 'Firma 1',
            dataUrl: tinyPng,
            ratio: 2,
            createdAt: 1,
            updatedAt: 1,
            isDefault: true,
          },
        },
      },
    );
    expect(bytes.byteLength).toBeGreaterThan(500);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
  });
});
