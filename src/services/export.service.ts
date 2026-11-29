import type { Response } from 'express';
import ExcelJS from 'exceljs';
import { Participant } from '../models/Participant';
import { csvCell } from '../utils/strings';
import { buildParticipantFilter, type ParticipantFilter } from './participant.service';

const COLUMNS = [
  'registrationId',
  'fullName',
  'mobileNumber',
  'email',
  'company',
  'location',
  'registrationStatus',
  'badgeGenerated',
  'checkedIn',
  'checkInDate',
  'createdAt',
] as const;

interface ExportRow {
  registrationId: string;
  fullName: string;
  mobileNumber: string;
  email: string;
  company: string;
  location: string;
  registrationStatus: string;
  badgeGenerated: boolean;
  checkedIn: boolean;
  checkInDate?: Date | null;
  createdAt: Date;
}

function rowValues(row: ExportRow): string[] {
  return [
    row.registrationId,
    row.fullName,
    row.mobileNumber,
    row.email,
    row.company,
    row.location,
    row.registrationStatus,
    row.badgeGenerated ? 'yes' : 'no',
    row.checkedIn ? 'yes' : 'no',
    row.checkInDate ? new Date(row.checkInDate).toISOString() : '',
    row.createdAt ? new Date(row.createdAt).toISOString() : '',
  ];
}

export async function streamParticipantExport(res: Response, filter: ParticipantFilter, format: 'csv' | 'xlsx') {
  const query = buildParticipantFilter(filter);
  const cursor = Participant.find(query).sort({ createdAt: -1 }).lean().cursor();

  try {
    if (format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="pjg2026-participants.csv"');
      res.write(`\uFEFF${COLUMNS.join(',')}\n`);
      for await (const doc of cursor) {
        const line = `${rowValues(doc as ExportRow).map(csvCell).join(',')}\n`;
        if (!res.write(line)) {
          await new Promise<void>((resolve) => res.once('drain', () => resolve()));
        }
      }
      res.end();
      return;
    }

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="pjg2026-participants.xlsx"');
    const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({ stream: res, useStyles: false });
    const sheet = workbook.addWorksheet('Participants');
    sheet.columns = COLUMNS.map((header) => ({ header, key: header, width: 24 }));
    for await (const doc of cursor) {
      const values = rowValues(doc as ExportRow);
      const record: Record<string, string> = {};
      COLUMNS.forEach((key, index) => {
        record[key] = values[index] ?? '';
      });
      sheet.addRow(record).commit();
    }
    sheet.commit();
    await workbook.commit();
  } finally {
    await cursor.close();
  }
}
