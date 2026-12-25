// Loaded only when the Share sheet opens, so it doesn't slow the app's start.
import { buildReport, fileName } from './report.js';
import { makePdf } from './pdf.js';
import { makeXlsx } from './xlsx.js';

/** Make the file, then hand it to the phone's share sheet, or download it on a computer. */
export async function exportTrip(kind, data) {
  const blob = await (kind === 'pdf' ? makePdf : makeXlsx)(buildReport(data));
  const file = new File([blob], fileName(data.name, kind), { type: blob.type });
  const phone = window.matchMedia?.('(pointer: coarse)').matches;
  if (phone && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: data.name });
      return 'shared';
    } catch (e) {
      if (e.name === 'AbortError') return 'cancelled';
      // e.g. the tap was too long ago for this browser: download instead
    }
  }
  const url = URL.createObjectURL(file);
  const a = Object.assign(document.createElement('a'), { href: url, download: file.name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return 'downloaded';
}
