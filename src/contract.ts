/** Florida contract package for the proposal PDF: payment schedule + the notices Florida law asks for on residential jobs.
 *  TEMPLATE ONLY — the wording below is copied from the statutes (F.S. 489.1425, 713.015, 489.119, 489.126) but it is not legal advice;
 *  have a Florida construction attorney review it before using it as a contract. */
import { store, Project } from './model';

export interface Milestone { name: string; pct: number }
export interface Contract { on: boolean; schedule: Milestone[]; payBy: string; terms: string }
export const CONTRACT_DEFAULT: Contract = {
  on: true,
  schedule: [{ name: 'Deposit at signing', pct: 10 }, { name: 'Permit issued / materials ordered', pct: 30 }, { name: 'Rough work passed inspection', pct: 30 }, { name: 'Substantial completion', pct: 20 }, { name: 'Final inspection passed + walkthrough', pct: 10 }],
  payBy: 'Check, Zelle or bank transfer to the contractor. No payment is collected through this document.',
  terms: 'Work per the attached design and estimate. Changes are made only by a written, signed change order. Permit and inspection fees included unless noted. Contractor will provide lien releases from anyone who has served a Notice to Owner before each payment.',
};
export function getContract(P: Project = store.p): Contract { const c = (P as any).contract as Partial<Contract> | undefined; return { ...CONTRACT_DEFAULT, ...(c || {}), schedule: (c?.schedule?.length ? c.schedule : CONTRACT_DEFAULT.schedule).map(m => ({ ...m })) }; }

export const RECOVERY_FUND = 'PAYMENT, UP TO A LIMITED AMOUNT, MAY BE AVAILABLE FROM THE FLORIDA HOMEOWNERS\' CONSTRUCTION RECOVERY FUND IF YOU LOSE MONEY ON A PROJECT PERFORMED UNDER CONTRACT, WHERE THE LOSS RESULTS FROM SPECIFIED VIOLATIONS OF FLORIDA LAW BY A LICENSED CONTRACTOR. FOR INFORMATION ABOUT THE RECOVERY FUND AND FILING A CLAIM, CONTACT THE FLORIDA CONSTRUCTION INDUSTRY LICENSING BOARD AT THE FOLLOWING TELEPHONE NUMBER AND ADDRESS:';
/** Board contact as published by DBPR (myfloridalicense.com, checked Dec 2026) — verify it is still current. */
export const CILB = 'Construction Industry Licensing Board, 2601 Blair Stone Road, Tallahassee, FL 32399-0791 · (850) 487-1395';
export const LIEN_NOTICE = 'ACCORDING TO FLORIDA\'S CONSTRUCTION LIEN LAW (SECTIONS 713.001-713.37, FLORIDA STATUTES), THOSE WHO WORK ON YOUR PROPERTY OR PROVIDE MATERIALS AND SERVICES AND ARE NOT PAID IN FULL HAVE A RIGHT TO ENFORCE THEIR CLAIM FOR PAYMENT AGAINST YOUR PROPERTY. THIS CLAIM IS KNOWN AS A CONSTRUCTION LIEN. IF YOUR CONTRACTOR OR A SUBCONTRACTOR FAILS TO PAY SUBCONTRACTORS, SUB-SUBCONTRACTORS, OR MATERIAL SUPPLIERS, THOSE PEOPLE WHO ARE OWED MONEY MAY LOOK TO YOUR PROPERTY FOR PAYMENT, EVEN IF YOU HAVE ALREADY PAID YOUR CONTRACTOR IN FULL. IF YOU FAIL TO PAY YOUR CONTRACTOR, YOUR CONTRACTOR MAY ALSO HAVE A LIEN ON YOUR PROPERTY. THIS MEANS IF A LIEN IS FILED YOUR PROPERTY COULD BE SOLD AGAINST YOUR WILL TO PAY FOR LABOR, MATERIALS, OR OTHER SERVICES THAT YOUR CONTRACTOR OR A SUBCONTRACTOR MAY HAVE FAILED TO PAY. TO PROTECT YOURSELF, YOU SHOULD STIPULATE IN THIS CONTRACT THAT BEFORE ANY PAYMENT IS MADE, YOUR CONTRACTOR IS REQUIRED TO PROVIDE YOU WITH A WRITTEN RELEASE OF LIEN FROM ANY PERSON OR COMPANY THAT HAS PROVIDED TO YOU A "NOTICE TO OWNER." FLORIDA\'S CONSTRUCTION LIEN LAW IS COMPLEX, AND IT IS RECOMMENDED THAT YOU CONSULT AN ATTORNEY.';
export const REVIEW_NOTE = 'Template prepared with Primus 3D. Statutory notices are copied from F.S. 489.1425 and 713.015; this is not legal advice — have a Florida construction attorney review these terms before relying on them.';

/** Problems to fix before the contract page is sendable. */
export function contractIssues(c: Contract, license: string): string[] {
  const out: string[] = []; const sum = c.schedule.reduce((s, m) => s + (+m.pct || 0), 0);
  if (!license.trim()) out.push('License # is blank — Florida requires it on every proposal and bid (F.S. 489.119). Add it in Business info.');
  if (Math.abs(sum - 100) > 0.01) out.push(`Payment schedule adds up to ${sum}% (should be 100%).`);
  return out;
}

/** Add the "Agreement & Florida notices" pages to a jsPDF document (landscape letter). */
/** Compute cent-accurate milestone amounts, placing any rounding remainder on the final milestone so they sum exactly to total. */
export function milestoneAmounts(total: number, schedule: Milestone[]): number[] {
  const rnd2 = (n: number) => Math.round(n * 100) / 100;
  const tot = rnd2(total);
  const amts = schedule.map(m => rnd2(tot * (+m.pct || 0) / 100));
  if (amts.length && tot > 0) {
    const sumPct = schedule.reduce((a, m) => a + (+m.pct || 0), 0);
    if (Math.abs(sumPct - 100) < 0.01) {
      const prev = amts.slice(0, -1).reduce((a, b) => a + b, 0);
      amts[amts.length - 1] = rnd2(tot - prev);
    }
  }
  return amts;
}
export function addContractPages(doc: any, opt: { total: number; money: (n: number) => string; biz: { name: string; phone: string; email: string; license: string }; P: Project }) {
  const c = getContract(opt.P); if (!c.on) return; const PW = doc.internal.pageSize.getWidth(), PH = doc.internal.pageSize.getHeight(); const B = opt.biz; const P = opt.P;
  doc.addPage(); doc.setTextColor(0); let y = 40; const X = 36, MW = PW - 72;
  const para = (t: string, size = 9, bold = false, gap = 4) => { doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); for (const ln of doc.splitTextToSize(t, MW)) { if (y > PH - 40) { doc.addPage(); y = 40; } doc.text(ln, X, y); y += size * 1.22; } y += gap; };
  doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.text('Agreement terms & Florida notices', X, y); y += 22;
  para(`Contractor: ${B.name || '________________'}${B.phone ? ' · ' + B.phone : ''}${B.email ? ' · ' + B.email : ''}`, 10);
  para(`Florida license #: ${B.license || '______________________  (required on every proposal — F.S. 489.119)'}`, 10, true);
  para(`Owner: ${P.client || '________________________'}     Job address: ${P.address || '________________________________'}`, 10, false, 8);
  // payment schedule
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.text('Payment schedule', X, y); y += 15; doc.setFontSize(9);
  doc.text('Milestone', X, y); doc.text('%', X + 330, y, { align: 'right' }); doc.text('Amount', X + 440, y, { align: 'right' }); y += 4; doc.setLineWidth(0.5); doc.line(X, y, X + 450, y); y += 11; doc.setFont('helvetica', 'normal');
  const amts = milestoneAmounts(opt.total, c.schedule); let sum = 0; c.schedule.forEach((m, i) => { const pct = +m.pct || 0; sum += pct; doc.text(m.name || '—', X, y); doc.text(pct + '%', X + 330, y, { align: 'right' }); doc.text(opt.total ? opt.money(amts[i]) : '___________', X + 440, y, { align: 'right' }); y += 13; });
  doc.line(X, y - 9, X + 450, y - 9); doc.setFont('helvetica', 'bold'); doc.text('Total', X, y + 2); doc.text(sum + '%', X + 330, y + 2, { align: 'right' }); doc.text(opt.total ? opt.money(opt.total) : 'price on request', X + 440, y + 2, { align: 'right' }); y += 18;
  para('How to pay: ' + c.payBy, 9);
  const dep = +c.schedule[0]?.pct || 0; if (dep > 10) para(`Because the deposit is more than 10% of the contract price, Florida law (F.S. 489.126) requires the contractor to apply for permits within 30 days and start work within 90 days after the permit is issued, unless the owner agrees otherwise in writing.`, 8.5);
  if (c.terms) para('Terms: ' + c.terms, 9, false, 10);
  // Recovery Fund (489.1425)
  para('FLORIDA HOMEOWNERS\' CONSTRUCTION RECOVERY FUND', 11, true, 2); para(RECOVERY_FUND, 9, true, 2); para(CILB, 9, true, 12);
  // Lien law notice (713.015): 12-pt, capitalized, boldface, signed and dated by the owner
  if (y > PH - 250) { doc.addPage(); y = 40; }
  para(LIEN_NOTICE, 12, true, 14);
  doc.setLineWidth(0.6); doc.line(X, y + 18, X + 260, y + 18); doc.line(X + 300, y + 18, X + 440, y + 18); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.text('Owner signature', X, y + 29); doc.text('Date', X + 300, y + 29); y += 44;
  doc.line(X, y + 18, X + 260, y + 18); doc.line(X + 300, y + 18, X + 440, y + 18); doc.text(`Contractor signature${B.name ? ' — ' + B.name : ''}`, X, y + 29); doc.text('Date', X + 300, y + 29);
  doc.setFontSize(7.5); doc.setTextColor(110); doc.text(doc.splitTextToSize(REVIEW_NOTE, MW), X, PH - 22); doc.setTextColor(0);
}
