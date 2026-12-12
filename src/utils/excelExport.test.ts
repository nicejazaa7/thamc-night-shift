import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_FIXED_RULES } from '../data/defaultRules';
import { buildScheduleWorkbookBuffer } from './excelExport';
import { buildMonthRows } from './scheduleEngine';

describe('excelExport', () => {
  it('creates a single styled worksheet matching Output.xlsx structure', async () => {
    const rows = buildMonthRows(2026, 11, DEFAULT_FIXED_RULES, {
      '2026-12-05': {
        doctor: 'พิชญุตม์พงศ์',
        updatedBy: 'กีรติ',
        medicalLicense: '54321',
        updatedAt: '2026-12-01T10:00:00.000Z',
      },
    });

    const buffer = await buildScheduleWorkbookBuffer({
      year: 2026,
      monthIndex0: 11,
      rows,
    });

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);

    // Strictly 1 sheet as requested
    expect(wb.worksheets).toHaveLength(1);
    const sheet = wb.worksheets[0];
    expect(sheet.name).toBe('ตารางเวร');

    // Title & subtitle
    expect(sheet.getCell('A1').value).toBe('ตารางปฏิบัติงานศูนย์การแพทย์ธรรมศาสตร์');
    expect(String(sheet.getCell('A2').value)).toContain('ประจำเดือนธันวาคม พ.ศ. 2569');

    // Headers
    expect(sheet.getCell('A3').value).toBe('วัน (Day)');
    expect(sheet.getCell('B3').value).toBe('วันที่ (Date)');
    expect(sheet.getCell('C3').value).toBe('แพทย์ผู้อยู่เวร (Doctor)');

    // Row 4 = Dec 1, 2026 (Tuesday)
    expect(sheet.getCell('A4').value).toBe('Tuesday');
    expect(sheet.getCell('B4').value).toBeInstanceOf(Date);
    expect(sheet.getCell('C4').value).toBe('กัญจน์');

    // Row 8 = Dec 5, 2026 (Saturday, overridden to พิชญุตม์พงศ์)
    expect(sheet.getCell('A8').value).toBe('Saturday');
    expect(sheet.getCell('C8').value).toBe('พิชญุตม์พงศ์');

    // Row 34 = Dec 31, 2026 (Thursday)
    expect(sheet.getCell('A34').value).toBe('Thursday');
    expect(sheet.getCell('C34').value).toBe('วิทวัส');

    // Page setup fit to 1 page
    expect(sheet.pageSetup.fitToPage).toBe(true);
    expect(sheet.pageSetup.fitToWidth).toBe(1);
    expect(sheet.pageSetup.fitToHeight).toBe(1);
  });
});
