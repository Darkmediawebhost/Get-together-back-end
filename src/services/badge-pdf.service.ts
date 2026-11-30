import fs from 'node:fs/promises';
import path from 'node:path';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import sharp from 'sharp';
import { badgeTemplatePath, fontsDir } from '../config/paths';
import { logger } from '../config/logger';
import type { BadgeLayout } from '../types/domain';
import { formatEventDate } from '../utils/dates';
import { formatMobileDisplay } from '../utils/mobile';
import { photoForBadge } from './image.service';
import { qrPng } from './qr.service';
import { readPhoto } from './storage.service';

const MM = 72 / 25.4;
export const BADGE_WIDTH_PT = 90 * MM;
export const BADGE_HEIGHT_PT = 120 * MM;
export const A4_WIDTH_PT = 210 * MM;
export const A4_HEIGHT_PT = 297 * MM;

const EMERALD = rgb(7 / 255, 92 / 255, 70 / 255);
const GOLD = rgb(201 / 255, 164 / 255, 76 / 255);
const INK = rgb(6 / 255, 61 / 255, 50 / 255);
const WHITE = rgb(1, 1, 1);
const MUTED = rgb(40 / 255, 72 / 255, 60 / 255);

export interface BadgeContent {
  fullName: string;
  company: string;
  location: string;
  email: string;
  mobileNumber: string;
  registrationId: string;
  photoJpeg: Buffer;
  qrPng: Buffer;
  showMobile: boolean;
  showCompany: boolean;
  showLocation: boolean;
  eventDateLabel: string;
}

export interface BadgeSource {
  fullName: string;
  company: string;
  location: string;
  email: string;
  mobileNumber: string;
  registrationId: string;
  photoUrl: string;
  photoPublicId: string;
  qrToken: string;
}

export interface TextLayout {
  size: number;
  lines: string[];
}

let regularFontBytes: Buffer | null = null;
let boldFontBytes: Buffer | null = null;

function drawPill(
  page: PDFPage,
  x: number,
  y: number,
  width: number,
  height: number,
  color: ReturnType<typeof rgb>,
): void {
  const radius = height / 2;
  page.drawEllipse({ x: x + radius, y: y + radius, xScale: radius, yScale: radius, color });
  page.drawEllipse({ x: x + width - radius, y: y + radius, xScale: radius, yScale: radius, color });
  page.drawRectangle({ x: x + radius, y, width: Math.max(0, width - height), height, color });
}

function drawCentered(
  page: PDFPage,
  text: string,
  font: PDFFont,
  size: number,
  centerX: number,
  baseline: number,
  color: ReturnType<typeof rgb>,
  charSpacing = 0,
): void {
  const width = font.widthOfTextAtSize(text, size) + charSpacing * Math.max(0, text.length - 1);
  page.drawText(text, { x: centerX - width / 2, y: baseline, size, font, color, charSpacing });
}

/** Keeps only glyphs the embedded font can draw, so one unusual name cannot abort a batch. */
export function glyphsForFont(text: string, font: PDFFont): string {
  let out = '';
  for (const char of text) {
    try {
      font.widthOfTextAtSize(char, 12);
      out += char;
    } catch {
      out += '?';
    }
  }
  return out.trim() || '-';
}

export function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const lines: string[] = [];
  let current = '';

  const pushWord = (word: string) => {
    if (font.widthOfTextAtSize(word, size) <= maxWidth) {
      if (!current) current = word;
      else if (font.widthOfTextAtSize(`${current} ${word}`, size) <= maxWidth) current = `${current} ${word}`;
      else {
        lines.push(current);
        current = word;
      }
      return;
    }
    if (current) {
      lines.push(current);
      current = '';
    }
    let chunk = '';
    for (const char of word) {
      const next = chunk + char;
      if (font.widthOfTextAtSize(next, size) <= maxWidth) chunk = next;
      else {
        if (chunk) lines.push(chunk);
        chunk = char;
      }
    }
    current = chunk;
  };

  for (const word of words) pushWord(word);
  if (current) lines.push(current);
  return lines;
}

function badgeLabel(value: string): string {
  return value
    .trim()
    .replace(/\S+/g, (word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase());
}

function ellipsize(text: string, font: PDFFont, size: number, maxWidth: number): string {
  if (font.widthOfTextAtSize(text, size) <= maxWidth) return text;
  let value = text;
  while (value.length > 1 && font.widthOfTextAtSize(`${value}…`, size) > maxWidth) {
    value = value.slice(0, -1);
  }
  return `${value}…`;
}

/** Shrinks and wraps so every line stays inside maxWidth and the block stays within maxLines. */
export function layoutField(
  text: string,
  font: PDFFont,
  maxWidth: number,
  maxSize: number,
  minSize: number,
  maxLines: number,
): TextLayout {
  let size = maxSize;
  let lines = wrapText(text, font, size, maxWidth);
  while (
    size > minSize &&
    (lines.length > maxLines || lines.some((line) => font.widthOfTextAtSize(line, size) > maxWidth + 0.2))
  ) {
    size = Math.max(minSize, size - 0.5);
    lines = wrapText(text, font, size, maxWidth);
    if (size === minSize) break;
  }
  if (lines.length > maxLines) {
    lines = lines.slice(0, maxLines);
    lines[maxLines - 1] = ellipsize(lines[maxLines - 1] ?? '', font, size, maxWidth);
  }
  lines = lines.map((line) =>
    font.widthOfTextAtSize(line, size) > maxWidth ? ellipsize(line, font, size, maxWidth) : line,
  );
  return { size, lines };
}

async function loadFonts(doc: PDFDocument): Promise<{ regular: PDFFont; bold: PDFFont }> {
  try {
    if (!regularFontBytes) regularFontBytes = await fs.readFile(path.join(fontsDir(), 'NotoSans-Regular.ttf'));
    if (!boldFontBytes) boldFontBytes = await fs.readFile(path.join(fontsDir(), 'NotoSans-Bold.ttf'));
    const regular = await doc.embedFont(regularFontBytes, { subset: true });
    const bold = await doc.embedFont(boldFontBytes, { subset: true });
    return { regular, bold };
  } catch (err) {
    logger.warn({ err }, 'Noto Sans could not be embedded; using Helvetica');
    return {
      regular: await doc.embedFont(StandardFonts.Helvetica),
      bold: await doc.embedFont(StandardFonts.HelveticaBold),
    };
  }
}

function drawBlock(
  page: PDFPage,
  layout: TextLayout,
  font: PDFFont,
  centerX: number,
  baseline: number,
  color: ReturnType<typeof rgb>,
  minBaseline: number,
): number {
  let cursor = baseline;
  for (const line of layout.lines) {
    if (cursor < minBaseline) break;
    drawCentered(page, line, font, layout.size, centerX, cursor, color);
    cursor -= layout.size * 1.25;
  }
  return cursor - layout.size * 0.15;
}

let templateBytes: Buffer | null = null; // clean card artwork v3
let edgeBytes: { left: Buffer; right: Buffer } | null = null;
let posterBytes: Buffer | null = null;

async function loadPoster(): Promise<Buffer> {
  if (!posterBytes) posterBytes = await fs.readFile(path.join(path.dirname(badgeTemplatePath()), 'mohabbath-badge.jpg'));
  return posterBytes;
}

async function isPlainPhoto(jpeg: Buffer): Promise<boolean> {
  const stats = await sharp(jpeg).stats();
  return stats.channels.slice(0, 3).every((channel) => channel.stdev < 6);
}

let logoBytes: Buffer | null = null;

async function loadLogo(): Promise<Buffer> {
  if (!logoBytes) logoBytes = await fs.readFile(path.join(path.dirname(badgeTemplatePath()), 'logo.jpg'));
  return logoBytes;
}

async function framedPhoto(jpeg: Buffer, inner: number, frame: number): Promise<Buffer> {
  const outer = inner + frame * 2;
  const radius = Math.round(outer * 0.14);
  const innerRadius = Math.round(inner * 0.14);
  const portrait = await sharp(jpeg).resize(inner, inner, { fit: 'cover', position: 'centre' }).png().toBuffer();
  const photoMask = Buffer.from(`<svg width="${inner}" height="${inner}"><rect width="${inner}" height="${inner}" rx="${innerRadius}" ry="${innerRadius}" fill="#fff"/></svg>`);
  const rounded = await sharp(portrait).composite([{ input: photoMask, blend: 'dest-in' }]).png().toBuffer();
  const gold = Buffer.from(`<svg width="${outer}" height="${outer}"><rect width="${outer}" height="${outer}" rx="${radius}" ry="${radius}" fill="#F9EB44"/></svg>`);
  return sharp({ create: { width: outer, height: outer, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([
      { input: gold, left: 0, top: 0 },
      { input: rounded, left: frame, top: frame },
    ])
    .png()
    .toBuffer();
}

async function loadTemplate(): Promise<Buffer> {
  if (!templateBytes) templateBytes = await fs.readFile(badgeTemplatePath());
  return templateBytes;
}

async function loadEdges(): Promise<{ left: Buffer; right: Buffer }> {
  if (!edgeBytes) {
    const source = await loadTemplate();
    const meta = await sharp(source).metadata();
    const width = meta.width ?? 571;
    const height = meta.height ?? 987;
    edgeBytes = {
      left: await sharp(source).extract({ left: 8, top: 0, width: 2, height }).png().toBuffer(),
      right: await sharp(source).extract({ left: Math.max(0, width - 10), top: 0, width: 2, height }).png().toBuffer(),
    };
  }
  return edgeBytes;
}


async function paintBadge(
  doc: PDFDocument,
  page: PDFPage,
  fonts: { regular: PDFFont; bold: PDFFont },
  content: BadgeContent,
  ox: number,
  oy: number,
  scale: number,
): Promise<void> {
  const pageW = 90 * MM * scale;
  const pageH = 120 * MM * scale;
  const gold = rgb(249 / 255, 235 / 255, 68 / 255);
  const poster = await doc.embedJpg(await loadPoster());
  page.drawImage(poster, { x: ox, y: oy, width: pageW, height: pageH });

  // Same points as .id-badge in frontend/src/styles.css, measured on the 280px preview.
  const cardH = 280 * (120 / 90);
  const px = (cssPx: number) => (cssPx / cardH) * pageH;
  const baseline = (bottomRatio: number, fontPx: number, lineHeight: number) =>
    oy + pageH * bottomRatio + ((lineHeight - 1) / 2) * fontPx + 0.2 * fontPx;

  const outer = pageW * 0.38;
  const frame = pageW * (3 / 280);
  const photoX = ox + (pageW - outer) / 2;
  const photoY = oy + pageH * (1 - 0.56) - outer;
  const portraitJpeg = (await isPlainPhoto(content.photoJpeg)) ? await loadLogo() : content.photoJpeg;
  const framed = await doc.embedPng(await framedPhoto(portraitJpeg, 420, Math.max(8, Math.round(420 * (frame / (outer - frame * 2))))));
  page.drawImage(framed, { x: photoX, y: photoY, width: outer, height: outer });

  const namePx = px(1.08 * 16);
  const name = layoutField(glyphsForFont(badgeLabel(content.fullName), fonts.bold), fonts.bold, pageW * 0.84, namePx, px(0.88 * 16), 1);
  drawCentered(page, name.lines[0] ?? '', fonts.bold, name.size, ox + pageW / 2, baseline(0.08, name.size, 1.15), WHITE, name.size * 0.01);
  if (content.showLocation && content.location) {
    const placePx = px(0.82 * 16);
    const place = layoutField(glyphsForFont(badgeLabel(content.location), fonts.bold), fonts.bold, pageW * 0.84, placePx, px(0.68 * 16), 1);
    drawCentered(page, place.lines[0] ?? '', fonts.bold, place.size, ox + pageW / 2, baseline(0.04, place.size, 1.2), gold, place.size * 0.04);
  }
}

function drawCropMarks(page: PDFPage, x: number, y: number, w: number, h: number): void {
  const len = 2.5 * MM;
  const gap = 0.8 * MM;
  const color = rgb(0.25, 0.28, 0.26);
  const segments: Array<[number, number, number, number]> = [
    [x - gap - len, y + h, x - gap, y + h],
    [x, y + h + gap, x, y + h + gap + len],
    [x + w + gap, y + h, x + w + gap + len, y + h],
    [x + w, y + h + gap, x + w, y + h + gap + len],
    [x - gap - len, y, x - gap, y],
    [x, y - gap - len, x, y - gap],
    [x + w + gap, y, x + w + gap + len, y],
    [x + w, y - gap - len, x + w, y - gap],
  ];
  for (const [x1, y1, x2, y2] of segments) {
    page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 0.4, color });
  }
}

function sheetGrid(layout: Exclude<BadgeLayout, 'native'>) {
  const margin = 8 * MM;
  const gutter = 8 * MM;
  const cols = layout === 'a4-1' ? 1 : 2;
  const rows = layout === 'a4-6' ? 3 : layout === 'a4-4' ? 2 : 1;
  const scale = Math.min(
    1,
    (A4_WIDTH_PT - margin * 2 - gutter * (cols - 1)) / (cols * BADGE_WIDTH_PT),
    (A4_HEIGHT_PT - margin * 2 - gutter * (rows - 1)) / (rows * BADGE_HEIGHT_PT),
  );
  return { cols, rows, scale, gutter };
}

export async function renderPdf(contents: BadgeContent[], layout: BadgeLayout): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle('Padubidri Jamath Get-Together 2026 – ID Badge');
  doc.setAuthor('Padubidri Jamath');
  const fonts = await loadFonts(doc);

  if (layout === 'native') {
    for (const content of contents) {
      const page = doc.addPage([BADGE_WIDTH_PT, BADGE_HEIGHT_PT]);
      await paintBadge(doc, page, fonts, content, 0, 0, 1);
    }
  } else if (layout === 'a4-1') {
    const margin = 5 * MM;
    const stickerW = 100 * MM;
    const stickerH = 140 * MM;
    const scale = Math.min(stickerW / BADGE_WIDTH_PT, stickerH / BADGE_HEIGHT_PT);
    const badgeH = BADGE_HEIGHT_PT * scale;
    for (const content of contents) {
      const page = doc.addPage([A4_WIDTH_PT, A4_HEIGHT_PT]);
      await paintBadge(doc, page, fonts, content, margin, A4_HEIGHT_PT - margin - badgeH, scale);
    }
  } else if (layout === 'a4-4') {
    const stickerW = 100 * MM;
    const stickerH = 140 * MM;
    const cols = 2;
    const perPage = 4;
    const scale = Math.min(stickerW / BADGE_WIDTH_PT, stickerH / BADGE_HEIGHT_PT);
    const badgeW = BADGE_WIDTH_PT * scale;
    const badgeH = BADGE_HEIGHT_PT * scale;
    const originX = (A4_WIDTH_PT - cols * stickerW) / 2;
    const top = A4_HEIGHT_PT - 5 * MM;
    for (let index = 0; index < contents.length; index += perPage) {
      const page = doc.addPage([A4_WIDTH_PT, A4_HEIGHT_PT]);
      const slice = contents.slice(index, index + perPage);
      for (let slot = 0; slot < slice.length; slot += 1) {
        const content = slice[slot];
        if (!content) continue;
        const col = slot % cols;
        const row = Math.floor(slot / cols);
        const cellX = originX + col * stickerW;
        const cellTop = top - row * stickerH;
        const x = cellX + (stickerW - badgeW) / 2;
        const y = cellTop - badgeH;
        await paintBadge(doc, page, fonts, content, x, y, scale);
      }
    }
  } else {
    const grid = sheetGrid(layout);
    const perPage = grid.cols * grid.rows;
    const badgeW = BADGE_WIDTH_PT * grid.scale;
    const badgeH = BADGE_HEIGHT_PT * grid.scale;
    for (let index = 0; index < contents.length; index += perPage) {
      const page = doc.addPage([A4_WIDTH_PT, A4_HEIGHT_PT]);
      const slice = contents.slice(index, index + perPage);
      const gridW = grid.cols * badgeW + (grid.cols - 1) * grid.gutter;
      const gridH = grid.rows * badgeH + (grid.rows - 1) * grid.gutter;
      const originX = (A4_WIDTH_PT - gridW) / 2;
      const originY = (A4_HEIGHT_PT - gridH) / 2;
      for (let slot = 0; slot < slice.length; slot += 1) {
        const col = slot % grid.cols;
        const row = Math.floor(slot / grid.cols);
        const x = originX + col * (badgeW + grid.gutter);
        const y = originY + (grid.rows - 1 - row) * (badgeH + grid.gutter);
        const content = slice[slot];
        if (!content) continue;
        await paintBadge(doc, page, fonts, content, x, y, grid.scale);
        drawCropMarks(page, x, y, badgeW, badgeH);
      }
    }
  }

  if (doc.getPageCount() === 0) doc.addPage([BADGE_WIDTH_PT, BADGE_HEIGHT_PT]);
  return doc.save();
}

export async function mergePdfs(parts: Uint8Array[]): Promise<Uint8Array> {
  if (parts.length === 1) return parts[0] ?? new Uint8Array();
  const merged = await PDFDocument.create();
  merged.setTitle('Padubidri Jamath Get-Together 2026 – ID Badges');
  for (const part of parts) {
    const doc = await PDFDocument.load(part);
    const pages = await merged.copyPages(doc, doc.getPageIndices());
    pages.forEach((page) => merged.addPage(page));
  }
  return merged.save();
}

export async function buildBadgeContent(
  participant: BadgeSource,
  options: {
    showMobile: boolean;
    showCompany: boolean;
    showLocation: boolean;
    eventDate: Date;
  },
): Promise<BadgeContent> {
  const original = await readPhoto(participant.photoPublicId, participant.photoUrl);
  return {
    fullName: participant.fullName,
    company: participant.company,
    location: participant.location,
    email: participant.email,
    mobileNumber: formatMobileDisplay(participant.mobileNumber),
    registrationId: participant.registrationId,
    photoJpeg: await photoForBadge(original),
    qrPng: await qrPng(participant.qrToken),
    showMobile: options.showMobile,
    showCompany: options.showCompany,
    showLocation: options.showLocation,
    eventDateLabel: formatEventDate(options.eventDate),
  };
}
