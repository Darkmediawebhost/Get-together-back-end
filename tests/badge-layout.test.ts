import { PDFDocument, StandardFonts } from 'pdf-lib';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { qrPng } from '../src/services/qr.service';
import {
  A4_HEIGHT_PT,
  A4_WIDTH_PT,
  BADGE_HEIGHT_PT,
  BADGE_WIDTH_PT,
  layoutField,
  renderPdf,
  type BadgeContent,
} from '../src/services/badge-pdf.service';
import { optimizePhoto } from '../src/services/image.service';
import { createQrToken } from '../src/utils/tokens';

async function content(name: string, company: string): Promise<BadgeContent> {
  const photo = await sharp({
    create: { width: 80, height: 100, channels: 3, background: { r: 20, g: 90, b: 70 } },
  })
    .jpeg()
    .toBuffer();
  return {
    fullName: name,
    company,
    location: 'Padubidri',
    email: 'amina@example.com',
    mobileNumber: '+91 98765 43210',
    registrationId: 'PJG26-000123',
    photoJpeg: photo,
    qrPng: await qrPng(createQrToken()),
    showMobile: true,
    showCompany: true,
    showLocation: true,
    eventDateLabel: '03 DECEMBER 2026',
  };
}

describe('badge layout', () => {
  it('shrinks and wraps long names so every line fits', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const maxWidth = 180;
    const layout = layoutField(
      'Mohammed Abdul Rahman Hussain International Trading Company Limited',
      font,
      maxWidth,
      13,
      7,
      2,
    );
    expect(layout.lines.length).toBeLessThanOrEqual(2);
    for (const line of layout.lines) {
      expect(font.widthOfTextAtSize(line, layout.size)).toBeLessThanOrEqual(maxWidth + 0.5);
    }
  });

  it('prints a native badge at 90mm by 120mm', async () => {
    const bytes = await renderPdf(
      [await content('Amina Sheikh', 'Seaside Traders')],
      'native',
    );
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    const page = doc.getPage(0);
    expect(page.getWidth()).toBeCloseTo(BADGE_WIDTH_PT, 2);
    expect(page.getHeight()).toBeCloseTo(BADGE_HEIGHT_PT, 2);
    expect(Buffer.from(bytes).subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('prints each badge on its own A4 page at the top left', async () => {
    const people = await Promise.all([1, 2].map((n) => content(`Person ${n}`, 'Seaside Traders')));
    const bytes = await renderPdf(people, 'a4-1');
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(2);
    for (const page of doc.getPages()) {
      expect(page.getWidth()).toBeCloseTo(A4_WIDTH_PT, 1);
      expect(page.getHeight()).toBeCloseTo(A4_HEIGHT_PT, 1);
    }
  });

  it('places four-up badges on A4 and spills onto a second page', async () => {
    const people = await Promise.all(
      [1, 2, 3, 4, 5].map((n) => content(`Person ${n}`, 'A very long company name that must wrap inside the badge')),
    );
    const bytes = await renderPdf(people, 'a4-4');
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(2);
    const page = doc.getPage(0);
    expect(page.getWidth()).toBeCloseTo(A4_WIDTH_PT, 1);
    expect(page.getHeight()).toBeCloseTo(A4_HEIGHT_PT, 1);
  });

  it('strips EXIF when optimizing a photo', async () => {
    const input = await sharp({
      create: { width: 48, height: 48, channels: 3, background: { r: 180, g: 30, b: 40 } },
    })
      .jpeg()
      .withMetadata({ exif: { IFD0: { ImageDescription: 'secret-exif-marker' } } })
      .toBuffer();
    const output = await optimizePhoto(input);
    const meta = await sharp(output).metadata();
    expect(meta.format).toBe('jpeg');
    expect(meta.exif).toBeUndefined();
    expect(output.includes(Buffer.from('secret-exif-marker'))).toBe(false);
  });
});
