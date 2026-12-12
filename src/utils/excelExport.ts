import ExcelJS from 'exceljs';
import { THAI_MONTH_NAMES } from '../data/defaultRules';
import type { ScheduleDayRow } from '../types/schedule';

export interface ExportScheduleOptions {
  year: number;
  monthIndex0: number;
  rows: ScheduleDayRow[];
}

export async function buildScheduleWorkbookBuffer({
  year,
  monthIndex0,
  rows,
}: ExportScheduleOptions): Promise<ArrayBuffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'THAMC Night Shift System';
  workbook.created = new Date();

  const thaiMonth = THAI_MONTH_NAMES[monthIndex0];
  const thaiYear = year + 543;

  const sheet = workbook.addWorksheet('ตารางเวร', {
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      horizontalCentered: true,
      margins: {
        left: 0.6,
        right: 0.6,
        top: 0.6,
        bottom: 0.6,
        header: 0.25,
        footer: 0.25,
      },
    },
    views: [{ state: 'frozen', ySplit: 3 }],
  });

  // Column widths generously sized so Thai names like พิชญุตม์พงศ์ never wrap/clip
  sheet.columns = [
    { key: 'day', width: 18 },
    { key: 'date', width: 18 },
    { key: 'doctor', width: 32 },
  ];

  const FONT_NAME = 'Sarabun';

  // Row 1: Main Title Banner
  sheet.mergeCells('A1:C1');
  const titleCell = sheet.getCell('A1');
  titleCell.value = 'ตารางปฏิบัติงานศูนย์การแพทย์ธรรมศาสตร์';
  titleCell.font = {
    name: FONT_NAME,
    size: 16,
    bold: true,
    color: { argb: 'FFFFFFFF' },
  };
  titleCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1B365D' },
  };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(1).height = 34;

  // Row 2: Month Subtitle
  sheet.mergeCells('A2:C2');
  const subtitleCell = sheet.getCell('A2');
  subtitleCell.value = `ประจำเดือน${thaiMonth} พ.ศ. ${thaiYear} (เวรอายุรกรรม IPD 18.00–07.00 น.)`;
  subtitleCell.font = {
    name: FONT_NAME,
    size: 12,
    bold: true,
    color: { argb: 'FF1E3A5F' },
  };
  subtitleCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFE8EEF6' },
  };
  subtitleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(2).height = 26;

  // Row 3: Table Column Headers
  const headerRow = sheet.getRow(3);
  headerRow.values = ['วัน (Day)', 'วันที่ (Date)', 'แพทย์ผู้อยู่เวร (Doctor)'];
  headerRow.height = 26;
  headerRow.eachCell((cell) => {
    cell.font = {
      name: FONT_NAME,
      size: 12,
      bold: true,
      color: { argb: 'FFFFFFFF' },
    };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF2B547E' },
    };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF1B365D' } },
      bottom: { style: 'medium', color: { argb: 'FF1B365D' } },
      left: { style: 'thin', color: { argb: 'FF4A6FA5' } },
      right: { style: 'thin', color: { argb: 'FF4A6FA5' } },
    };
  });

  // Rows 4+: Daily Shift Data (matching Output.xlsx Day | Date | Doctor structure)
  rows.forEach((item, idx) => {
    const excelRow = sheet.getRow(4 + idx);
    // Use UTC midnight so Excel renders exact calendar date without timezone shift
    const utcDate = new Date(Date.UTC(year, monthIndex0, item.dayOfMonth));

    excelRow.values = [item.weekdayFull, utcDate, item.currentDoctor];
    excelRow.height = 22;

    const isLast = idx === rows.length - 1;
    const rowBg = item.isHoliday
      ? 'FFFFE4E6' // soft rose tint for public holidays
      : item.isWeekend
      ? 'FFFFF4E6' // warm soft amber tint for Sat/Sun
      : idx % 2 === 1
      ? 'FFF8FAFC' // subtle zebra stripe on weekdays
      : 'FFFFFFFF';

    excelRow.eachCell((cell, colNum) => {
      cell.font = {
        name: FONT_NAME,
        size: 11.5,
        bold: colNum === 3 || item.isWeekend || item.isHoliday,
        color: {
          argb:
            colNum === 1 && item.isHoliday
              ? 'FFBE123C'
              : colNum === 1 && item.isWeekend
              ? 'FF9A3412'
              : 'FF0F172A',
        },
      };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: rowBg },
      };
      cell.alignment = {
        horizontal: 'center',
        vertical: 'middle',
      };
      if (colNum === 2) {
        cell.numFmt = 'd/mm/yyyy';
      }
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: {
          style: isLast ? 'medium' : 'thin',
          color: { argb: isLast ? 'FF1B365D' : 'FFCBD5E1' },
        },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      };
    });
  });

  // Clean footer note
  const footerRowNum = 4 + rows.length + 1;
  sheet.mergeCells(`A${footerRowNum}:C${footerRowNum}`);
  const footerCell = sheet.getCell(`A${footerRowNum}`);
  const exportedAt = new Intl.DateTimeFormat('th-TH', {
    timeZone: 'Asia/Bangkok',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date());
  footerCell.value = `รวม ${rows.length} เวร • ส่งออกเมื่อ ${exportedAt} น.`;
  footerCell.font = {
    name: FONT_NAME,
    size: 9.5,
    italic: true,
    color: { argb: 'FF64748B' },
  };
  footerCell.alignment = { horizontal: 'right', vertical: 'middle' };

  const buffer = await workbook.xlsx.writeBuffer();
  return buffer as ArrayBuffer;
}

export async function downloadScheduleExcel(
  options: ExportScheduleOptions
): Promise<string> {
  const buffer = await buildScheduleWorkbookBuffer(options);
  const mm = String(options.monthIndex0 + 1).padStart(2, '0');
  const filename = `THAMC_Shift_${options.year}-${mm}.xlsx`;

  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Defer revocation so iOS Safari / WebKit finishes initiating the blob download
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 10_000);

  return filename;
}
