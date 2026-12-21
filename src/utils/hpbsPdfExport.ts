import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { DEFAULT_REGIONS } from '../data/initialData';
import {
  CommodityStabilityAnalysis,
  HpbsCommodityAggregation,
  HpbsMonthlyPeriod,
  HpbsRespondentRecord,
} from '../types/hpbs';

const BRAND_GREEN: [number, number, number] = [4, 120, 87]; // emerald-700
const BRAND_DARK: [number, number, number] = [15, 23, 42]; // slate-900
const SUBTLE_BG: [number, number, number] = [248, 250, 252]; // slate-50
const BORDER_COLOR: [number, number, number] = [203, 213, 225]; // slate-300

function formatRupiah(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '-';
  return new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(val);
}

function formatNumber(val: number, decimals: number = 2): string {
  if (!Number.isFinite(val)) return '-';
  return val.toFixed(decimals);
}

function slugifyFilePart(input: string, maxLen: number = 28): string {
  return (input || 'data')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, maxLen) || 'data';
}

function drawPdfHeader(
  doc: jsPDF,
  title: string,
  subtitle: string,
  metaLine: string,
  summaryBadges: { label: string; value: string; color?: [number, number, number] }[] = []
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 12;

  // Top accent bar
  doc.setFillColor(...BRAND_GREEN);
  doc.rect(0, 0, pageWidth, 4, 'F');

  // Agency label
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...BRAND_GREEN);
  doc.text('BPS PROVINSI KALIMANTAN BARAT  •  SEHARGA (HARMONISASI HARGA 6100)', margin, 11);

  // Print timestamp on right
  const printDate = new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date());
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`Dicetak: ${printDate}`, pageWidth - margin, 11, { align: 'right' });

  // Main title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...BRAND_DARK);
  doc.text(title, margin, 18);

  // Subtitle + meta line
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(subtitle, margin, 23);

  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(metaLine, margin, 27.5);

  let nextY = 31;

  // Optional KPI summary strip
  if (summaryBadges.length > 0) {
    const gap = 3;
    const availW = pageWidth - margin * 2;
    const cardW = (availW - gap * (summaryBadges.length - 1)) / summaryBadges.length;
    const cardH = 11.5;

    summaryBadges.forEach((b, i) => {
      const x = margin + i * (cardW + gap);
      doc.setFillColor(...SUBTLE_BG);
      doc.setDrawColor(...BORDER_COLOR);
      doc.setLineWidth(0.2);
      doc.roundedRect(x, nextY, cardW, cardH, 1.5, 1.5, 'FD');

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(100, 116, 139);
      doc.text(b.label, x + 3, nextY + 4);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      const valColor = b.color || BRAND_DARK;
      doc.setTextColor(...valColor);
      doc.text(b.value, x + 3, nextY + 9);
    });

    nextY += cardH + 4;
  } else {
    doc.setDrawColor(...BORDER_COLOR);
    doc.setLineWidth(0.3);
    doc.line(margin, nextY - 1, pageWidth - margin, nextY - 1);
    nextY += 2;
  }

  return nextY;
}

function addPageFooters(doc: jsPDF, footerLabel: string) {
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;

  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setDrawColor(...BORDER_COLOR);
    doc.setLineWidth(0.2);
    doc.line(margin, pageHeight - 9, pageWidth - margin, pageHeight - 9);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(footerLabel, margin, pageHeight - 5);
    doc.text(`Halaman ${i} dari ${pageCount}`, pageWidth - margin, pageHeight - 5, {
      align: 'right',
    });
  }
}

function statusCellColor(status: string): [number, number, number] {
  if (status === 'NAIK') return [190, 18, 60]; // rose-700
  if (status === 'TURUN') return [29, 78, 216]; // blue-700
  return [51, 65, 85]; // slate-700
}

function statusCellBg(status: string): [number, number, number] | null {
  if (status === 'NAIK') return [255, 241, 242]; // rose-50
  if (status === 'TURUN') return [239, 246, 255]; // blue-50
  return null;
}

// ---------------------------------------------------------------------------
// 1. Submenu: Agregat Se-Kalbar
// ---------------------------------------------------------------------------
export function exportHpbsAgregatToPdf(
  aggregations: HpbsCommodityAggregation[],
  options: {
    periodTitle: string;
    filterDescription?: string;
  }
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const margin = 12;

  const naikCount = aggregations.filter((a) => a.status === 'NAIK').length;
  const turunCount = aggregations.filter((a) => a.status === 'TURUN').length;
  const stabilCount = aggregations.filter((a) => a.status === 'STABIL').length;
  const ekstremCount = aggregations.filter((a) => Math.abs(a.kalbarRh - 100) > 3).length;

  const startY = drawPdfHeader(
    doc,
    'Laporan Agregat Relatif Harga (RH) SHPB Se-Kalimantan Barat',
    `Periode Survei: ${options.periodTitle}`,
    `Filter Aktif: ${options.filterDescription || 'Semua Komoditas'}  •  Total Baris: ${aggregations.length} komoditas`,
    [
      { label: 'Total Komoditas', value: `${aggregations.length}` },
      { label: 'Harga Naik (RH > 100)', value: `${naikCount}`, color: [190, 18, 60] },
      { label: 'Harga Turun (RH < 100)', value: `${turunCount}`, color: [29, 78, 216] },
      { label: 'Stabil (RH = 100)', value: `${stabilCount}`, color: [4, 120, 87] },
      { label: 'Fluktuasi Ekstrem (>3%)', value: `${ekstremCount}`, color: [180, 83, 9] },
    ]
  );

  const head = [
    [
      'No',
      'Kode',
      'Komoditas',
      'Kuesioner',
      'Satuan',
      'Rata2 Geo (N-1)',
      'Rata2 Geo (N)',
      'RH Kalbar',
      'Perub. (%)',
      'Status',
      'Wilayah',
      'Responden',
      'Catatan',
    ],
  ];

  const body = aggregations.map((a, idx) => [
    idx + 1,
    a.kodeKomoditas,
    a.komoditas,
    a.kuesioner,
    a.satuanStandar || '-',
    formatRupiah(a.kalbarGeoPrev),
    formatRupiah(a.kalbarGeoCurr),
    formatNumber(a.kalbarRh, 2),
    `${a.percentChange > 0 ? '+' : ''}${formatNumber(a.percentChange, 2)}%`,
    a.status,
    `${a.monitoredRegionsCount}/14`,
    a.totalRespondents,
    (a.customNote || a.catatan || '').slice(0, 80),
  ]);

  autoTable(doc, {
    startY,
    head,
    body,
    margin: { left: margin, right: margin, bottom: 13 },
    theme: 'grid',
    styles: {
      fontSize: 6.8,
      cellPadding: 1.6,
      valign: 'middle',
      lineColor: BORDER_COLOR,
      lineWidth: 0.15,
      textColor: [30, 41, 59],
    },
    headStyles: {
      fillColor: BRAND_GREEN,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
      fontSize: 6.8,
    },
    alternateRowStyles: { fillColor: [250, 252, 254] },
    columnStyles: {
      0: { halign: 'center', cellWidth: 8 },
      1: { halign: 'center', cellWidth: 19 },
      2: { cellWidth: 46, fontStyle: 'bold' },
      3: { halign: 'center', cellWidth: 16 },
      4: { halign: 'center', cellWidth: 13 },
      5: { halign: 'right', cellWidth: 21 },
      6: { halign: 'right', cellWidth: 21 },
      7: { halign: 'center', cellWidth: 16, fontStyle: 'bold' },
      8: { halign: 'center', cellWidth: 16 },
      9: { halign: 'center', cellWidth: 14, fontStyle: 'bold' },
      10: { halign: 'center', cellWidth: 13 },
      11: { halign: 'center', cellWidth: 14 },
      12: { cellWidth: 'auto' },
    },
    didParseCell(data) {
      if (data.section === 'body' && (data.column.index === 7 || data.column.index === 8 || data.column.index === 9)) {
        const status = String(data.row.raw?.[9] || '');
        data.cell.styles.textColor = statusCellColor(status);
        const bg = statusCellBg(status);
        if (bg) data.cell.styles.fillColor = bg;
      }
    },
  });

  addPageFooters(doc, `SHPB / V-HPBS • Agregat Se-Kalbar • ${options.periodTitle}`);
  doc.save(
    `SHPB_Agregat_Kalbar_${slugifyFilePart(options.periodTitle)}_${new Date().toISOString().slice(0, 10)}.pdf`
  );
}

// ---------------------------------------------------------------------------
// 2. Submenu: Matriks 14 Kab/Kota
// ---------------------------------------------------------------------------
export function exportHpbsMatriksToPdf(
  aggregations: HpbsCommodityAggregation[],
  options: {
    periodTitle: string;
    filterDescription?: string;
  }
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const margin = 8;

  const shortRegionLabel = (name: string) =>
    name
      .replace('Kapuas Hulu', 'K. Hulu')
      .replace('Kayong Utara', 'K. Utara')
      .replace('Kubu Raya', 'K. Raya')
      .replace('Kota Pontianak', 'Pontianak')
      .replace('Kota Singkawang', 'Singkawang')
      .replace('Bengkayang', 'Bengkyg');

  const naikCount = aggregations.filter((a) => a.status === 'NAIK').length;
  const turunCount = aggregations.filter((a) => a.status === 'TURUN').length;
  const stabilCount = aggregations.filter((a) => a.status === 'STABIL').length;

  const startY = drawPdfHeader(
    doc,
    'Matriks Relatif Harga (RH) SHPB 14 Kabupaten/Kota Se-Kalbar',
    `Periode Survei: ${options.periodTitle}`,
    `Filter Aktif: ${options.filterDescription || 'Semua Komoditas'}  •  Nilai > 100: Naik (merah)  |  < 100: Turun (biru)  |  100: Stabil`,
    [
      { label: 'Komoditas', value: `${aggregations.length}` },
      { label: 'Kalbar Naik', value: `${naikCount}`, color: [190, 18, 60] },
      { label: 'Kalbar Turun', value: `${turunCount}`, color: [29, 78, 216] },
      { label: 'Kalbar Stabil', value: `${stabilCount}`, color: [4, 120, 87] },
    ]
  );

  const head = [
    ['No', 'Komoditas', 'Kalbar', ...DEFAULT_REGIONS.map((r) => shortRegionLabel(r.name))],
  ];

  const body = aggregations.map((item, idx) => [
    idx + 1,
    item.komoditas,
    formatNumber(item.kalbarRh, 2),
    ...DEFAULT_REGIONS.map((r) => {
      const reg = item.regionalData[r.id];
      return reg ? formatNumber(reg.rh, 1) : '-';
    }),
  ]);

  const colStyles: Record<number, any> = {
    0: { halign: 'center', cellWidth: 7 },
    1: { cellWidth: 42, fontStyle: 'bold' },
    2: { halign: 'center', cellWidth: 13.5, fontStyle: 'bold', fillColor: [236, 253, 245] },
  };
  DEFAULT_REGIONS.forEach((_, idx) => {
    colStyles[3 + idx] = { halign: 'center', cellWidth: 15.6 };
  });

  autoTable(doc, {
    startY,
    head,
    body,
    margin: { left: margin, right: margin, bottom: 13 },
    theme: 'grid',
    styles: {
      fontSize: 6.2,
      cellPadding: 1.3,
      valign: 'middle',
      lineColor: BORDER_COLOR,
      lineWidth: 0.15,
      textColor: [30, 41, 59],
    },
    headStyles: {
      fillColor: BRAND_GREEN,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
      fontSize: 6.2,
    },
    alternateRowStyles: { fillColor: [250, 252, 254] },
    columnStyles: colStyles,
    didParseCell(data) {
      if (data.section === 'body' && data.column.index >= 2) {
        const text = String(data.cell.raw || '');
        if (text === '-') {
          data.cell.styles.textColor = [148, 163, 184];
          return;
        }
        const val = parseFloat(text);
        if (!Number.isNaN(val)) {
          if (val > 100.005) {
            data.cell.styles.textColor = [190, 18, 60];
            data.cell.styles.fillColor = [255, 241, 242];
            data.cell.styles.fontStyle = 'bold';
          } else if (val < 99.995) {
            data.cell.styles.textColor = [29, 78, 216];
            data.cell.styles.fillColor = [239, 246, 255];
            data.cell.styles.fontStyle = 'bold';
          }
        }
      }
    },
  });

  addPageFooters(doc, `SHPB / V-HPBS • Matriks 14 Kab/Kota • ${options.periodTitle}`);
  doc.save(
    `SHPB_Matriks_14KabKota_${slugifyFilePart(options.periodTitle)}_${new Date().toISOString().slice(0, 10)}.pdf`
  );
}

// ---------------------------------------------------------------------------
// 3. Submenu: Detail Responden (V-HPBS)
// ---------------------------------------------------------------------------
export function exportHpbsRespondenToPdf(
  records: HpbsRespondentRecord[],
  options: {
    periodTitle: string;
    regionName?: string;
    filterDescription?: string;
  }
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const margin = 9;

  const naikCount = records.filter((r) => r.status === 'NAIK').length;
  const turunCount = records.filter((r) => r.status === 'TURUN').length;
  const stabilCount = records.filter((r) => r.status === 'STABIL').length;
  const adjustedCount = records.filter((r) => r.isAdjusted).length;

  const startY = drawPdfHeader(
    doc,
    'Laporan Detail Responden Pedagang SHPB (Format V-HPBS)',
    `Periode Survei: ${options.periodTitle}  •  Cakupan: ${options.regionName || 'Semua Kab/Kota Se-Kalbar'}`,
    `Filter Aktif: ${options.filterDescription || 'Semua Data Pencacahan'}  •  Total Baris: ${records.length} responden`,
    [
      { label: 'Total Pencacahan', value: `${records.length}` },
      { label: 'Harga Naik', value: `${naikCount}`, color: [190, 18, 60] },
      { label: 'Harga Turun', value: `${turunCount}`, color: [29, 78, 216] },
      { label: 'Stabil', value: `${stabilCount}`, color: [4, 120, 87] },
      { label: 'Disesuaikan', value: `${adjustedCount}`, color: [180, 83, 9] },
    ]
  );

  const head = [
    [
      'No',
      'Kab/Kota',
      'Responden',
      'Komoditas',
      'Satuan',
      'Kues.',
      'M1 (N-1)',
      'M2 (N-1)',
      'M1 (N)',
      'M2 (N)',
      'Geo N-1',
      'Geo N',
      'RH',
      'Status',
      'Catatan',
    ],
  ];

  const body = records.map((r, idx) => [
    idx + 1,
    r.kabKotaName,
    r.responden,
    r.komoditas,
    r.satuanStandar || '-',
    r.kuesioner,
    formatRupiah(r.m1Prev),
    r.m2Prev > 0 ? formatRupiah(r.m2Prev) : '-',
    formatRupiah(r.m1Curr),
    r.m2Curr > 0 ? formatRupiah(r.m2Curr) : '-',
    formatRupiah(r.geoPrev),
    formatRupiah(r.geoCurr),
    formatNumber(r.rh, 2),
    r.status,
    [r.catatanM1, r.catatanM2, r.adjustmentNote].filter(Boolean).join('; ').slice(0, 60),
  ]);

  autoTable(doc, {
    startY,
    head,
    body,
    margin: { left: margin, right: margin, bottom: 13 },
    theme: 'grid',
    styles: {
      fontSize: 5.9,
      cellPadding: 1.2,
      valign: 'middle',
      lineColor: BORDER_COLOR,
      lineWidth: 0.14,
      textColor: [30, 41, 59],
    },
    headStyles: {
      fillColor: BRAND_GREEN,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
      fontSize: 5.9,
    },
    alternateRowStyles: { fillColor: [250, 252, 254] },
    columnStyles: {
      0: { halign: 'center', cellWidth: 7 },
      1: { cellWidth: 19 },
      2: { cellWidth: 32 },
      3: { cellWidth: 30, fontStyle: 'bold' },
      4: { halign: 'center', cellWidth: 11 },
      5: { halign: 'center', cellWidth: 13 },
      6: { halign: 'right', cellWidth: 15 },
      7: { halign: 'right', cellWidth: 15 },
      8: { halign: 'right', cellWidth: 15 },
      9: { halign: 'right', cellWidth: 15 },
      10: { halign: 'right', cellWidth: 16 },
      11: { halign: 'right', cellWidth: 16 },
      12: { halign: 'center', cellWidth: 13, fontStyle: 'bold' },
      13: { halign: 'center', cellWidth: 12, fontStyle: 'bold' },
      14: { cellWidth: 'auto' },
    },
    didParseCell(data) {
      if (data.section === 'body' && (data.column.index === 12 || data.column.index === 13)) {
        const status = String(data.row.raw?.[13] || '');
        data.cell.styles.textColor = statusCellColor(status);
        const bg = statusCellBg(status);
        if (bg) data.cell.styles.fillColor = bg;
      }
    },
  });

  addPageFooters(doc, `SHPB / V-HPBS • Detail Responden • ${options.periodTitle}`);
  doc.save(
    `SHPB_Detail_Responden_${slugifyFilePart(options.regionName || 'Kalbar')}_${slugifyFilePart(options.periodTitle)}_${new Date().toISOString().slice(0, 10)}.pdf`
  );
}

// ---------------------------------------------------------------------------
// 4. Submenu: Series Bulanan & Stabilitas RH
// ---------------------------------------------------------------------------
export function exportHpbsStabilityToPdf(
  analyses: CommodityStabilityAnalysis[],
  periods: HpbsMonthlyPeriod[],
  options: {
    scopeLabel: string;
    filterDescription?: string;
  }
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const margin = 9;

  const sortedPeriods = [...periods].sort((a, b) => a.id.localeCompare(b.id));
  const sangatStabil = analyses.filter((a) => a.stabilityLevel === 'SANGAT_STABIL').length;
  const moderat = analyses.filter((a) => a.stabilityLevel === 'MODERAT').length;
  const fluktuatif = analyses.filter((a) => a.stabilityLevel === 'FLUKTUATIF').length;
  const pernahBerubah = analyses.filter((a) => a.changedRhCount > 0).length;

  const startY = drawPdfHeader(
    doc,
    'Laporan Series Bulanan & Stabilitas Relatif Harga (RH) SHPB',
    `Cakupan Wilayah: ${options.scopeLabel}  •  Jumlah Periode: ${sortedPeriods.length} bulan`,
    `Filter Aktif: ${options.filterDescription || 'Semua Data'}  •  Total Baris: ${analyses.length}`,
    [
      { label: 'Total Baris', value: `${analyses.length}` },
      { label: 'Sangat Stabil', value: `${sangatStabil}`, color: [4, 120, 87] },
      { label: 'Moderat', value: `${moderat}`, color: [180, 83, 9] },
      { label: 'Fluktuatif', value: `${fluktuatif}`, color: [190, 18, 60] },
      { label: 'Pernah Berubah (≠100)', value: `${pernahBerubah}`, color: [109, 40, 217] },
    ]
  );

  // Limit inline period columns if there are very many periods so the table stays legible on A4 Landscape
  const visiblePeriods = sortedPeriods.slice(-8);

  const head = [
    [
      'No',
      'Komoditas',
      'Wilayah',
      'Kues.',
      ...visiblePeriods.map((p) => p.shortLabel || p.label.slice(0, 6)),
      'RH≠100',
      'Rata2 RH',
      'Volatil.',
      'Stabilitas',
    ],
  ];

  const body = analyses.map((a, idx) => {
    const pointMap = new Map(a.series.map((s) => [s.periodId, s]));
    const periodCells = visiblePeriods.map((p) => {
      const pt = pointMap.get(p.id);
      return pt ? formatNumber(pt.rh, 1) : '-';
    });
    const stabilityText =
      a.stabilityLevel === 'SANGAT_STABIL'
        ? 'Sangat Stabil'
        : a.stabilityLevel === 'MODERAT'
        ? 'Moderat'
        : 'Fluktuatif';

    return [
      idx + 1,
      a.komoditas,
      a.scopeType === 'kalbar' ? 'Agregat Kalbar' : a.regionName || '-',
      a.kuesioner,
      ...periodCells,
      `${a.changedRhCount}/${a.totalMonths}x`,
      formatNumber(a.averageRh, 2),
      `${formatNumber(a.volatility, 2)}%`,
      stabilityText,
    ];
  });

  const periodStartIdx = 4;
  const changedColIdx = periodStartIdx + visiblePeriods.length;
  const stabilityColIdx = changedColIdx + 3;

  const colStyles: Record<number, any> = {
    0: { halign: 'center', cellWidth: 7 },
    1: { cellWidth: 42, fontStyle: 'bold' },
    2: { cellWidth: 26 },
    3: { halign: 'center', cellWidth: 14 },
    [changedColIdx]: { halign: 'center', cellWidth: 15, fontStyle: 'bold' },
    [changedColIdx + 1]: { halign: 'center', cellWidth: 15 },
    [changedColIdx + 2]: { halign: 'center', cellWidth: 14 },
    [stabilityColIdx]: { halign: 'center', cellWidth: 20, fontStyle: 'bold' },
  };
  visiblePeriods.forEach((_, idx) => {
    colStyles[periodStartIdx + idx] = { halign: 'center' };
  });

  autoTable(doc, {
    startY,
    head,
    body,
    margin: { left: margin, right: margin, bottom: 13 },
    theme: 'grid',
    styles: {
      fontSize: 6,
      cellPadding: 1.25,
      valign: 'middle',
      lineColor: BORDER_COLOR,
      lineWidth: 0.14,
      textColor: [30, 41, 59],
    },
    headStyles: {
      fillColor: BRAND_GREEN,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
      fontSize: 6,
    },
    alternateRowStyles: { fillColor: [250, 252, 254] },
    columnStyles: colStyles,
    didParseCell(data) {
      if (data.section !== 'body') return;

      // Color monthly RH cells
      if (data.column.index >= periodStartIdx && data.column.index < changedColIdx) {
        const text = String(data.cell.raw || '');
        const val = parseFloat(text);
        if (!Number.isNaN(val)) {
          if (val > 100.005) {
            data.cell.styles.textColor = [190, 18, 60];
            data.cell.styles.fillColor = [255, 241, 242];
          } else if (val < 99.995) {
            data.cell.styles.textColor = [29, 78, 216];
            data.cell.styles.fillColor = [239, 246, 255];
          }
        }
      }

      // Color Stability level badge column
      if (data.column.index === stabilityColIdx) {
        const label = String(data.cell.raw || '');
        if (label === 'Fluktuatif') {
          data.cell.styles.textColor = [190, 18, 60];
          data.cell.styles.fillColor = [255, 241, 242];
        } else if (label === 'Moderat') {
          data.cell.styles.textColor = [180, 83, 9];
          data.cell.styles.fillColor = [254, 243, 199];
        } else {
          data.cell.styles.textColor = [4, 120, 87];
          data.cell.styles.fillColor = [236, 253, 245];
        }
      }
    },
  });

  const periodNote =
    sortedPeriods.length > visiblePeriods.length
      ? ` (Menampilkan ${visiblePeriods.length} periode terakhir dari ${sortedPeriods.length})`
      : '';
  addPageFooters(
    doc,
    `SHPB / V-HPBS • Series Bulanan & Stabilitas • ${options.scopeLabel}${periodNote}`
  );
  doc.save(
    `SHPB_Series_Stabilitas_${slugifyFilePart(options.scopeLabel)}_${new Date().toISOString().slice(0, 10)}.pdf`
  );
}
