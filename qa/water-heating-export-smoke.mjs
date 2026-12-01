import { mkdir, writeFile } from 'node:fs/promises';
import { openSizingAuditRuntime } from '../scripts/lib/sizingAuditRuntime.mjs';
import { createDefaultWaterHeating } from '../src/utils/waterHeating.js';
import { buildQuotationPDF } from '../src/utils/pdfGenerator.js';
import { buildReport } from '../src/utils/reportBuilder.js';
import { renderReportPdf } from '../src/utils/reportPdf.js';
const runtime = await openSizingAuditRuntime();
try {
  const waterHeating = { ...createDefaultWaterHeating(), enabled: true, method: 'SOLAR_HEAT_PUMP', dailyLitres: 250, peakLitres: 100, tankLitres: 200,
    cop: 3, ambientC: 20, heatPumpThermalKw: 2, heatPumpMaxInputKw: 1, surgeMultiplier: 2, backupKw: 3,
    collectorAreaM2: 14.63, collectorEfficiencyPct: 40, monthlyIrradiation: [5,5,5,5,5,1,5,5,5,5,5,5],
    performanceReference: 'SYNTHETIC layout fixture - entered test conditions, no manufacturer approval',
    solarReference: 'SYNTHETIC resource fixture - not measured weather', tariffKes: 25, includeInQuote: true,
    costs: { SOLAR_HEAT_PUMP: 200000 }, quoteTaxCode: 'VAT_STANDARD', quoteReference: 'SYNTHETIC all-inclusive package for layout QA' };
  const project = { ...runtime.defaults, client: 'SYNTHETIC Water Heating Export QA', location: 'Layout test only', waterHeating, isDemo: true };
  const loads = [{ id: 'synthetic', name: 'SYNTHETIC other demand', qty: 1, watts: 1000, dayHours: 4, nightHours: 1, surge: 1, critical: true }];
  const sizing = runtime.size(project, loads);
  const dir = 'qa/water-heating-export-20261105'; await mkdir(dir,{recursive:true});
  const quote = buildQuotationPDF(project,sizing,loads);
  await writeFile(`${dir}/synthetic-quotation.pdf`, Buffer.from(quote.output('arraybuffer')));
  const report = renderReportPdf(buildReport('engineer',{project,sizing,loads}));
  await writeFile(`${dir}/synthetic-engineer-report.pdf`,Buffer.from(report.output('arraybuffer')));
  console.log(JSON.stringify({quotePages:quote.getNumberOfPages(),reportPages:report.getNumberOfPages(),synthetic:true}));
} finally { await runtime.close(); }
