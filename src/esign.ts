// Finger e-signature on the proposal: signature_pad (MIT) to draw, pdf-lib (MIT) to add a signature page with the
// customer's name, chosen option and price, date/time, device info and SHA-256 fingerprints of the proposal and the design.
// Nothing goes to a server: the signed PDF is shared from the customer's phone to the contractor.
export async function sha256(data: ArrayBuffer | Uint8Array | string): Promise<string> {
  const buf = typeof data === 'string' ? new TextEncoder().encode(data) : data instanceof Uint8Array ? data : new Uint8Array(data);
  const h = await crypto.subtle.digest('SHA-256', buf as any); return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}
export async function makePad(canvas: HTMLCanvasElement) {
  const { default: SignaturePad } = await import('signature_pad'); const r = Math.max(window.devicePixelRatio || 1, 1);
  const w = canvas.offsetWidth || 320, h = canvas.offsetHeight || 160; canvas.width = w * r; canvas.height = h * r; canvas.getContext('2d')!.scale(r, r);
  return new SignaturePad(canvas, { penColor: '#0b2a6f', minWidth: 0.8, maxWidth: 2.6, backgroundColor: 'rgba(255,255,255,0)' });
}
export interface SignInfo { name: string; option: string; price: string; project: string; address?: string; contractor: string; consentText: string; signaturePng: string; designJson: string }
/** Appends a signature certificate page to the proposal PDF. Returns the signed PDF and the fingerprints. */
export async function signPdf(proposal: Blob, s: SignInfo): Promise<{ blob: Blob; docHash: string; designHash: string; when: string }> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const bytes = new Uint8Array(await proposal.arrayBuffer()); const docHash = await sha256(bytes); const designHash = await sha256(s.designJson);
  const pdf = await PDFDocument.load(bytes); const page = pdf.addPage([792, 612]); const font = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const now = new Date(); const when = `${now.toLocaleString('en-US', { dateStyle: 'long', timeStyle: 'long' })} (${now.toISOString()})`;
  let y = 560; const line = (t: string, f = font, size = 11, color = rgb(0, 0, 0)) => { for (const part of wrap(t, f, size, 720)) { page.drawText(part, { x: 36, y, size, font: f, color }); y -= size + 5; } };
  const wrap = (t: string, f: any, size: number, maxW: number) => { const out: string[] = []; let cur = ''; for (const w of t.split(' ')) { const nx = cur ? cur + ' ' + w : w; if (f.widthOfTextAtSize(nx, size) > maxW && cur) { out.push(cur); cur = w; } else cur = nx; } if (cur) out.push(cur); return out; };
  line('Customer approval & electronic signature', bold, 18); y -= 6;
  line(`Project: ${s.project}${s.address ? ' — ' + s.address : ''}`); line(`Contractor: ${s.contractor}`); line(`Option chosen: ${s.option}${s.price ? ' — ' + s.price : ''}`, bold); y -= 4;
  line(`Signed by: ${s.name}`, bold); line(`Date and time: ${when}`);
  const png = await pdf.embedPng(s.signaturePng); const sw = 300, sh = sw * png.height / png.width; y -= sh + 4; page.drawImage(png, { x: 36, y, width: sw, height: sh }); page.drawLine({ start: { x: 36, y: y - 2 }, end: { x: 376, y: y - 2 }, thickness: 0.8, color: rgb(0.3, 0.3, 0.3) }); y -= 18;
  line('Consent:', bold, 10); line(s.consentText, font, 9, rgb(0.2, 0.2, 0.2)); y -= 6;
  line('Fingerprints (SHA-256) — any change to the proposal or design after signing changes these:', bold, 9);
  line(`Proposal pages 1–${pdf.getPageCount() - 1}: ${docHash}`, font, 8); line(`Design data: ${designHash}`, font, 8);
  line(`Device: ${navigator.userAgent.slice(0, 160)}`, font, 7, rgb(0.4, 0.4, 0.4));
  pdf.setTitle(`Signed proposal — ${s.project}`); pdf.setSubject(`Approved ${s.option} by ${s.name}`); pdf.setModificationDate(now);
  const out = await pdf.save(); return { blob: new Blob([out as any], { type: 'application/pdf' }), docHash, designHash, when };
}
