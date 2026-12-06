import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

let memoryAuthToken: string | null = null;

export function setAuthToken(token: string | null) {
  memoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

export async function apiFetch<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has("Content-Type") && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  if (memoryAuthToken) {
    headers.set("Authorization", `Bearer ${memoryAuthToken}`);
  }

  const res = await fetch(`/api${path}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Permintaan gagal (${res.status})`);
  }
  return data as T;
}

export function formatRupiah(amount: number | string | null | undefined): string {
  const num = Number(amount ?? 0);
  return `Rp ${num.toLocaleString("id-ID")}`;
}

export function formatDateID(iso: string | null | undefined, withTime = false): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

export function exportToExcel(filename: string, sheets: { name: string; rows: Record<string, any>[] }[]) {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const ws = XLSX.utils.json_to_sheet(s.rows.length > 0 ? s.rows : [{ Keterangan: "Tidak ada data" }]);
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
  }
  XLSX.writeFile(wb, `${filename}.xlsx`);
}

export function exportInvoicePdf(inv: any) {
  const doc = new jsPDF();
  doc.setFontSize(16);
  doc.setTextColor(184, 32, 45);
  doc.text("SELARAS+ — INVOICE RESMI BPPD", 14, 18);

  doc.setFontSize(9);
  doc.setTextColor(115, 119, 125);
  doc.text("Biaya Pengganti Pengolahan Darah (Sesuai UU Kesehatan No. 17/2023 — Darah Tidak Diperjualbelikan)", 14, 24);

  doc.setDrawColor(229, 229, 226);
  doc.line(14, 28, 196, 28);

  doc.setFontSize(10);
  doc.setTextColor(52, 58, 64);
  doc.text(`No. Invoice: ${inv.invoice_number}`, 14, 36);
  doc.text(`No. Permintaan: ${inv.request_number}`, 14, 42);
  doc.text(`Status: ${String(inv.status).toUpperCase()}`, 14, 48);
  doc.text(`Tanggal Terbit: ${formatDateID(inv.created_at, true)}`, 14, 54);

  doc.text(`Penerbit (PMI/UTD): ${inv.pmi_unit_name}`, 110, 36);
  doc.text(`Penerima (Rumah Sakit): ${inv.hospital_name}`, 110, 42);
  if (inv.paid_at) {
    doc.text(`Tanggal Lunas: ${formatDateID(inv.paid_at, true)}`, 110, 48);
  }

  const rows = (inv.items || []).map((item: any) => [
    `${item.komponen_darah} (${item.golongan_darah})`,
    `${item.qty_kantong} kantong`,
    formatRupiah(item.tarif_satuan_snapshot),
    formatRupiah(item.line_total),
  ]);

  autoTable(doc, {
    startY: 62,
    head: [["Komponen & Golongan", "Jumlah", "Tarif Snapshot", "Subtotal"]],
    body: rows,
    headStyles: { fillColor: [184, 32, 45], textColor: 255 },
    styles: { fontSize: 9 },
  });

  const finalY = (doc as any).lastAutoTable?.finalY ?? 110;
  doc.setFontSize(11);
  doc.setTextColor(52, 58, 64);
  doc.text(`Total Tagihan BPPD: ${formatRupiah(inv.total_amount)}`, 14, finalY + 12);

  if (inv.payments && inv.payments.length > 0) {
    const p = inv.payments[0];
    doc.setFontSize(9);
    doc.setTextColor(115, 119, 125);
    doc.text(`Metode Pembayaran: ${p.payment_method} (${p.payment_channel}) — Ref: ${p.payment_ref}`, 14, finalY + 19);
  }

  doc.save(`${inv.invoice_number}.pdf`);
}

export function exportTableReportPdf(title: string, subtitle: string, head: string[], body: (string | number)[][], filename: string) {
  const doc = new jsPDF({ orientation: head.length > 6 ? "landscape" : "portrait" });
  doc.setFontSize(15);
  doc.setTextColor(184, 32, 45);
  doc.text(`SELARAS+ — ${title}`, 14, 18);
  doc.setFontSize(9);
  doc.setTextColor(115, 119, 125);
  doc.text(`${subtitle} | Dicetak: ${new Date().toLocaleString("id-ID")}`, 14, 24);

  autoTable(doc, {
    startY: 30,
    head: [head],
    body: body.length > 0 ? body : [["Tidak ada data", ...Array(Math.max(0, head.length - 1)).fill("")]],
    headStyles: { fillColor: [184, 32, 45], textColor: 255 },
    styles: { fontSize: 8 },
  });

  doc.save(`${filename}.pdf`);
}
