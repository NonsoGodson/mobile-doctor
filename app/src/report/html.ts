// The doctor-ready report as a page that the phone turns into a PDF.

export interface ReportRow { when: string; value: string; status: string; context: string }
export interface ReportSection {
  title: string;
  rows: ReportRow[];
  summary: string; // e.g. "12 readings, average 128/82 mmHg"
}

export const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export function buildReportHtml(o: { generatedOn: string; days: number; sections: ReportSection[]; medicines?: string[] }): string {
  const sections = o.sections
    .filter((s) => s.rows.length > 0)
    .map(
      (s) => `<h2>${esc(s.title)}</h2><p class="sum">${esc(s.summary)}</p>
<table><thead><tr><th>Date and time</th><th>Reading</th><th>Status</th><th>Note</th></tr></thead><tbody>
${s.rows.map((r) => `<tr><td>${esc(r.when)}</td><td>${esc(r.value)}</td><td>${esc(r.status)}</td><td>${esc(r.context)}</td></tr>`).join('\n')}
</tbody></table>`,
    )
    .join('\n');
  const meds = o.medicines?.length
    ? `<h2>Medicines I take</h2><ul>${o.medicines.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>`
    : '';
  return `<!doctype html><html><head><meta charset="utf-8"><style>
body{font-family:Arial,Helvetica,sans-serif;color:#10201F;margin:28px}
h1{color:#0B6B66;margin:0 0 4px}h2{margin:22px 0 4px;font-size:16px}
.meta,.sum{color:#4A5C5A;font-size:12px;margin:2px 0 6px}
table{width:100%;border-collapse:collapse;font-size:12px}
th,td{border:1px solid #CBD8D6;padding:5px 6px;text-align:left}th{background:#E8F3F1}
.foot{margin-top:24px;font-size:11px;color:#4A5C5A;border-top:1px solid #CBD8D6;padding-top:8px}
</style></head><body>
<h1>Mobile Doctor health report</h1>
<p class="meta">Last ${o.days} days. Created ${esc(o.generatedOn)}.</p>
${sections || '<p>There are no readings in this period.</p>'}
${meds}
<p class="foot">Readings were entered by the person, imported from a health app, or estimated with the phone camera
(marked "phone camera estimate"). Camera estimates are not medical measurements. This report is not a diagnosis;
it is meant to help a conversation with a doctor.</p>
</body></html>`;
}
