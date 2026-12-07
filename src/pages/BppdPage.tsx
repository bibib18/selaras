import { useEffect, useState } from "react";
import { apiFetch, exportInvoicePdf, formatDateID, formatRupiah } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { KOMPONEN_DARAH } from "../shared/blood";
import { QrCodeDisplay } from "../components/ui/QrCodeBox";
import { StatusBadge } from "../components/ui/StatusBadge";
import { Check, CheckCircle2, Copy, Download, ShieldAlert, ShieldCheck } from "lucide-react";

const STATIC_CHANNELS = [
  {
    method: "QRIS" as const,
    channel: "QRIS Statis SELARAS",
    number: "ID.CO.SELARAS.PMI.010211-STATIS",
    holder: "UTD PMI — BPPD SELARAS",
    note: "Pindai QRIS statis resmi PMI/SELARAS menggunakan aplikasi mobile banking atau e-wallet sesuai nominal tagihan.",
  },
  {
    method: "Virtual Account" as const,
    channel: "Mandiri Virtual Account",
    number: "8809-0020-2600-001",
    holder: "UTD PMI — BPPD SELARAS",
    note: "Transfer ke nomor Virtual Account statis Bank Mandiri di atas sesuai nominal tepat tagihan BPPD.",
  },
  {
    method: "E-Wallet" as const,
    channel: "GoPay / OVO / DANA",
    number: "0811-5555-2026",
    holder: "Bendahara BPPD PMI",
    note: "Kirim dana melalui aplikasi e-wallet ke nomor tujuan statis Bendahara BPPD PMI.",
  },
  {
    method: "Transfer Bank" as const,
    channel: "BRI Corporate",
    number: "0091-01-000889-30-4",
    holder: "UTD PMI — BPPD SELARAS",
    note: "Transfer antarbank/BRI dan cantumkan nomor invoice pada berita acara transfer.",
  },
];

export function BppdPage() {
  const { user } = useAuth();
  const [subTab, setSubTab] = useState<"invoices" | "tariffs">("invoices");
  const [invoices, setInvoices] = useState<any[]>([]);
  const [selectedInv, setSelectedInv] = useState<any>(null);
  const [tariffs, setTariffs] = useState<any[]>([]);
  const [method, setMethod] = useState<"QRIS" | "Virtual Account" | "E-Wallet" | "Transfer Bank">("QRIS");
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  // Tariff form
  const [tKomp, setTKomp] = useState("PRC");
  const [tNama, setTNama] = useState("");
  const [tNominal, setTNominal] = useState("50000");

  async function loadAll() {
    const [invRes, tarRes] = await Promise.all([
      apiFetch<{ invoices: any[] }>("/bppd/invoices"),
      apiFetch<{ tariffs: any[] }>("/bppd/tariffs"),
    ]);
    setInvoices(invRes.invoices);
    setTariffs(tarRes.tariffs);
    if (invRes.invoices.length > 0) {
      const updated = selectedInv
        ? invRes.invoices.find((i) => i.id === selectedInv.id) || invRes.invoices[0]
        : invRes.invoices[0];
      setSelectedInv(updated);
    }
  }

  useEffect(() => {
    loadAll().catch((e) => setErr(e.message));
  }, []);

  const selectedStatic = STATIC_CHANNELS.find((c) => c.method === method) || STATIC_CHANNELS[0];

  function copyText(text: string) {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  async function handleConfirmStaticPayment() {
    if (!selectedInv || submitting) return;
    setMsg("");
    setErr("");
    setSubmitting(true);
    try {
      const idempotencyKey = `static-${selectedInv.id}-${method}-${Date.now()}`;
      const res = await apiFetch<{ payment: any }>(`/bppd/invoices/${selectedInv.id}/pay`, {
        method: "POST",
        body: JSON.stringify({
          payment_method: selectedStatic.method,
          payment_channel: selectedStatic.channel,
          idempotency_key: idempotencyKey,
        }),
      });
      setMsg(
        `Pembayaran statis ${res.payment.payment_ref} (${selectedStatic.method}) berhasil dikonfirmasi. Status tagihan kini LUNAS.`
      );
      await loadAll();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddTariff(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    setErr("");
    try {
      await apiFetch("/bppd/tariffs", {
        method: "POST",
        body: JSON.stringify({
          komponen_darah: tKomp,
          nama_komponen_biaya: tNama,
          nominal: Number(tNominal),
          berlaku_mulai: new Date().toISOString().slice(0, 10),
        }),
      });
      setTNama("");
      setMsg("Komponen tarif BPPD baru ditambahkan (tidak mengubah invoice lama).");
      loadAll();
    } catch (e2) {
      setErr((e2 as Error).message);
    }
  }

  const settledPayment = selectedInv?.payments?.find((p: any) => p.status === "settlement") || selectedInv?.payments?.[0];
  const isBpjs = selectedInv?.penjamin === "bpjs";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 rounded-lg border border-[#E5E5E2] bg-white p-1">
          <button
            type="button"
            onClick={() => setSubTab("invoices")}
            className={`rounded-md px-3 py-1.5 text-xs font-medium ${
              subTab === "invoices" ? "bg-[#B8202D] text-white" : "text-[#73777D] hover:text-[#343A40]"
            }`}
          >
            Tagihan & Pembayaran BPPD
          </button>
          <button
            type="button"
            onClick={() => setSubTab("tariffs")}
            className={`rounded-md px-3 py-1.5 text-xs font-medium ${
              subTab === "tariffs" ? "bg-[#B8202D] text-white" : "text-[#73777D] hover:text-[#343A40]"
            }`}
          >
            Pengaturan Komponen Tarif
          </button>
        </div>

        <span className="text-xs text-[#73777D]">
          Metode Pembayaran: <strong className="text-[#343A40]">Statis (QRIS / VA / E-Wallet / Transfer Bank)</strong>
        </span>
      </div>

      {msg && <div className="rounded-md border border-[#D3E3D8] bg-[#EEF4F0] px-4 py-2.5 text-xs text-[#527A63]">{msg}</div>}
      {err && <div className="rounded-md border border-[#F2C7CE] bg-[#FBEAEC] px-4 py-2.5 text-xs text-[#8F1725]">{err}</div>}

      {subTab === "invoices" && (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Invoice List */}
          <div className="space-y-2.5 lg:col-span-4">
            <h2 className="text-sm font-semibold text-[#343A40]">Daftar Tagihan BPPD ({invoices.length})</h2>
            {invoices.map((inv) => (
              <button
                key={inv.id}
                type="button"
                onClick={() => setSelectedInv(inv)}
                className={`w-full rounded-lg border p-4 text-left transition-colors ${
                  selectedInv?.id === inv.id ? "border-[#B8202D] bg-[#FBEAEC]/30" : "border-[#E5E5E2] bg-white hover:bg-[#F5F5F3]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tabular text-xs font-bold text-[#343A40]">{inv.invoice_number}</span>
                  <StatusBadge status={inv.status} />
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <p className="text-xs text-[#73777D]">{inv.hospital_name}</p>
                  {inv.penjamin === "bpjs" && (
                    <span className="inline-flex items-center rounded bg-[#EEF4F0] px-1.5 py-0.5 text-[10px] font-semibold text-[#527A63]">
                      BPJS Kesehatan
                    </span>
                  )}
                </div>
                <div className="mt-2 flex items-center justify-between text-xs">
                  <span className="font-mono-tabular text-[#73777D]">{inv.request_number}</span>
                  <span className="font-mono-tabular font-bold text-[#B8202D]">{formatRupiah(inv.total_amount)}</span>
                </div>
              </button>
            ))}
          </div>

          {/* Invoice Detail & Static Payment */}
          <div className="lg:col-span-8">
            {!selectedInv ? (
              <div className="rounded-lg border border-[#E5E5E2] bg-white p-8 text-center text-xs text-[#73777D]">
                Pilih tagihan BPPD di sebelah kiri untuk melihat rincian snapshot biaya.
              </div>
            ) : (
              <div className="space-y-5 rounded-lg border border-[#E5E5E2] bg-white p-6">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E5E5E2] pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-mono-tabular text-lg font-bold text-[#343A40]">{selectedInv.invoice_number}</h3>
                      <StatusBadge status={selectedInv.status} />
                      {isBpjs && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-[#D3E3D8] bg-[#EEF4F0] px-2 py-0.5 text-[11px] font-semibold text-[#527A63]">
                          <ShieldCheck className="size-3" /> Ditanggung BPJS Kesehatan
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-[#73777D]">
                      {selectedInv.pmi_unit_name} → {selectedInv.hospital_name} · Permintaan{" "}
                      <span className="font-mono-tabular">{selectedInv.request_number}</span>
                      {isBpjs && selectedInv.no_sep_bpjs && (
                        <>
                          {" "}
                          · No. SEP: <span className="font-mono-tabular font-semibold text-[#343A40]">{selectedInv.no_sep_bpjs}</span>
                        </>
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => exportInvoicePdf(selectedInv)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#E5E5E2] bg-[#F5F5F3] px-3 py-1.5 text-xs font-medium text-[#343A40] hover:bg-[#E5E5E2]"
                  >
                    <Download className="size-3.5" /> Unduh Invoice PDF
                  </button>
                </div>

                {isBpjs && (
                  <div className="rounded-md border border-[#D3E3D8] bg-[#EEF4F0] px-4 py-3 text-xs text-[#343A40]">
                    <p className="font-semibold text-[#527A63]">Skema Penjaminan BPJS Kesehatan (Pasien Rp 0)</p>
                    <p className="mt-0.5 text-[#73777D]">
                      Pasien tidak dikenakan biaya darah. Tagihan BPPD ini diselesaikan secara B2B antara{" "}
                      <strong className="text-[#343A40]">{selectedInv.hospital_name}</strong> dan{" "}
                      <strong className="text-[#343A40]">{selectedInv.pmi_unit_name}</strong> sebagai dokumen audit & klaim INA-CBGs.
                    </p>
                  </div>
                )}

                {/* Itemized Snapshot */}
                <div className="overflow-x-auto rounded-md border border-[#E5E5E2]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#E5E5E2] bg-[#F5F5F3] text-[#73777D]">
                      <tr>
                        <th className="px-3 py-2">Komponen & Golongan</th>
                        <th className="px-3 py-2 text-center">Jumlah</th>
                        <th className="px-3 py-2 text-right">Tarif Snapshot</th>
                        <th className="px-3 py-2 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E5E2]">
                      {(selectedInv.items || []).map((item: any) => (
                        <tr key={item.id}>
                          <td className="px-3 py-2.5">
                            <p className="font-semibold text-[#343A40]">
                              {item.komponen_darah} ({item.golongan_darah})
                            </p>
                            <p className="mt-0.5 text-[11px] text-[#73777D]">
                              {JSON.parse(item.breakdown_json || "[]")
                                .map((b: any) => `${b.nama}: ${formatRupiah(b.nominal)}`)
                                .join(" · ")}
                            </p>
                          </td>
                          <td className="px-3 py-2.5 text-center font-mono-tabular">{item.qty_kantong} kantong</td>
                          <td className="px-3 py-2.5 text-right font-mono-tabular">{formatRupiah(item.tarif_satuan_snapshot)}</td>
                          <td className="px-3 py-2.5 text-right font-mono-tabular font-semibold">{formatRupiah(item.line_total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-[#F5F5F3] px-4 py-3 text-sm font-bold">
                  <div>
                    <span>Total Tagihan BPPD</span>
                    {isBpjs && <span className="ml-2 text-xs font-normal text-[#527A63]">(B2B RS → PMI · Pasien Rp 0)</span>}
                  </div>
                  <span className="font-mono-tabular text-[#B8202D]">{formatRupiah(selectedInv.total_amount)}</span>
                </div>

                {/* Static Payment Panel for Unpaid / Pending Invoices */}
                {selectedInv.status !== "settlement" &&
                  (user?.role === "rumah_sakit" || user?.role === "petugas" || user?.role === "admin") && (
                    <div className="space-y-4 border-t border-[#E5E5E2] pt-4">
                      <h4 className="text-xs font-semibold text-[#343A40]">Pilih Metode Pembayaran Statis</h4>
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                        {STATIC_CHANNELS.map((opt) => (
                          <button
                            key={opt.method}
                            type="button"
                            onClick={() => setMethod(opt.method)}
                            className={`rounded-md border p-2.5 text-left text-xs transition-colors ${
                              method === opt.method
                                ? "border-[#B8202D] bg-[#FBEAEC] font-semibold text-[#8F1725]"
                                : "border-[#E5E5E2] hover:bg-[#F5F5F3]"
                            }`}
                          >
                            <p>{opt.method}</p>
                            <p className="mt-0.5 text-[11px] font-normal text-[#73777D]">{opt.channel}</p>
                          </button>
                        ))}
                      </div>

                      {/* Static Payment Instruction Box */}
                      <div className="rounded-md border border-[#E5E5E2] bg-[#FAF9F7] p-4 text-xs">
                        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                          <div className="space-y-1.5">
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#73777D]">
                              Instruksi Pembayaran Statis — {selectedStatic.channel}
                            </p>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono-tabular text-base font-bold text-[#343A40]">{selectedStatic.number}</span>
                              <button
                                type="button"
                                onClick={() => copyText(selectedStatic.number)}
                                className="inline-flex items-center gap-1 rounded border border-[#E5E5E2] bg-white px-2 py-0.5 text-[11px] font-medium text-[#343A40] hover:bg-[#F5F5F3]"
                              >
                                {copied ? <Check className="size-3 text-[#527A63]" /> : <Copy className="size-3" />}
                                {copied ? "Tersalin" : "Salin"}
                              </button>
                            </div>
                            <p className="text-[#73777D]">
                              Penerima: <strong className="text-[#343A40]">{selectedStatic.holder}</strong> · Nominal:{" "}
                              <strong className="font-mono-tabular text-[#B8202D]">{formatRupiah(selectedInv.total_amount)}</strong>
                            </p>
                            <p className="text-[11px] text-[#73777D]">{selectedStatic.note}</p>
                          </div>

                          {selectedStatic.method === "QRIS" && (
                            <div className="shrink-0">
                              <QrCodeDisplay
                                value={`${selectedStatic.number}|INV:${selectedInv.invoice_number}|AMT:${selectedInv.total_amount}`}
                                size={112}
                                caption="QRIS Statis SELARAS"
                              />
                            </div>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={submitting}
                        onClick={handleConfirmStaticPayment}
                        className="inline-flex h-10 items-center gap-2 rounded-md bg-[#B8202D] px-5 text-xs font-medium text-white hover:bg-[#8F1725] disabled:opacity-60"
                      >
                        <CheckCircle2 className="size-4" />
                        {submitting ? "Memproses..." : `Konfirmasi Pembayaran (${selectedStatic.method})`}
                      </button>
                    </div>
                  )}

                {/* Settled Receipt Box */}
                {selectedInv.status === "settlement" && settledPayment && (
                  <div className="rounded-md border border-[#D3E3D8] bg-[#EEF4F0] p-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-[#527A63]">
                          Pembayaran Terkonfirmasi Lunas — <span className="font-mono-tabular">{settledPayment.payment_ref}</span>
                        </p>
                        <p className="mt-1 text-[#343A40]">
                          Metode: <strong>{settledPayment.payment_method}</strong> ({settledPayment.payment_channel})
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#73777D]">
                          Tujuan: <span className="font-mono-tabular">{settledPayment.payment_instruction}</span> · Lunas:{" "}
                          {formatDateID(selectedInv.paid_at || settledPayment.settled_at, true)}
                        </p>
                      </div>
                      <StatusBadge status={settledPayment.status} />
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-2 border-t border-[#E5E5E2] pt-3 text-[11px] text-[#73777D]">
                  <ShieldAlert className="size-3.5 shrink-0" />
                  <span>BPPD adalah Biaya Pengganti Pengolahan Darah (non-komersial sesuai UU Kesehatan No. 17/2023).</span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === "tariffs" && (
        <div className="grid gap-6 lg:grid-cols-12">
          {(user?.role === "petugas" || user?.role === "admin") && (
            <form onSubmit={handleAddTariff} className="rounded-lg border border-[#E5E5E2] bg-white p-5 lg:col-span-4">
              <h2 className="text-sm font-semibold text-[#343A40]">Tambah Komponen Biaya BPPD</h2>
              <p className="mt-1 text-xs text-[#73777D]">Perubahan tarif hanya berlaku untuk tagihan baru; invoice lama mempertahankan snapshot.</p>
              <div className="mt-4 space-y-3 text-xs">
                <div>
                  <label className="block font-medium">Komponen Darah</label>
                  <select value={tKomp} onChange={(e) => setTKomp(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] bg-white px-2">
                    {KOMPONEN_DARAH.map((k) => <option key={k} value={k}>{k}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-medium">Nama Komponen Biaya</label>
                  <input required value={tNama} onChange={(e) => setTNama(e.target.value)} placeholder="Contoh: Biaya Uji NAT" className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-3" />
                </div>
                <div>
                  <label className="block font-medium">Nominal (Rp)</label>
                  <input type="number" required min={0} value={tNominal} onChange={(e) => setTNominal(e.target.value)} className="mt-1 h-9 w-full rounded border border-[#E5E5E2] px-3 font-mono-tabular" />
                </div>
                <button type="submit" className="h-9 w-full rounded-md bg-[#B8202D] font-medium text-white hover:bg-[#8F1725]">
                  Simpan Komponen Tarif
                </button>
              </div>
            </form>
          )}

          <div className={`rounded-lg border border-[#E5E5E2] bg-white p-5 ${user?.role === "rumah_sakit" ? "lg:col-span-12" : "lg:col-span-8"}`}>
            <h2 className="text-sm font-semibold text-[#343A40]">Daftar Komponen Tarif BPPD Berlaku</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E5E5E2] text-[#73777D]">
                  <tr>
                    <th className="py-2 pr-3">Komponen</th>
                    <th className="py-2 pr-3">Nama Biaya</th>
                    <th className="py-2 pr-3">Mulai Berlaku</th>
                    <th className="py-2 text-right">Nominal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E2]">
                  {tariffs.map((t) => (
                    <tr key={t.id}>
                      <td className="py-2.5 pr-3 font-mono-tabular font-semibold text-[#B8202D]">{t.komponen_darah}</td>
                      <td className="py-2.5 pr-3">
                        <p className="font-medium text-[#343A40]">{t.nama_komponen_biaya}</p>
                        <p className="text-[11px] text-[#73777D]">{t.keterangan}</p>
                      </td>
                      <td className="py-2.5 pr-3 font-mono-tabular text-[#73777D]">{formatDateID(t.berlaku_mulai)}</td>
                      <td className="py-2.5 text-right font-mono-tabular font-semibold">{formatRupiah(t.nominal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}