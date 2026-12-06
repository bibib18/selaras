import { useEffect, useState } from "react";
import { apiFetch, exportTableReportPdf, formatDateID, formatRupiah } from "../lib/api";
import { useAuth, type UserRole } from "../context/AuthContext";
import { ChartCard } from "../components/ui/ChartCard";
import { StatusBadge } from "../components/ui/StatusBadge";
import { AlertTriangle, BrainCircuit, Download, Send } from "lucide-react";

const ROLE_PROMPTS: Record<UserRole, string[]> = {
  admin: [
    "Berapa total stok darah seluruh UTD?",
    "UTD mana yang memiliki stok kritis atau mendekati kedaluwarsa?",
    "Buatkan ringkasan laporan operasional & BPPD bulan ini.",
  ],
  petugas: [
    "Kantong darah mana yang mendekati kedaluwarsa?",
    "Berapa jumlah permintaan yang belum diproses?",
    "Buatkan ringkasan transaksi BPPD unit saya.",
  ],
  rumah_sakit: [
    "Bagaimana status permintaan darah saya?",
    "Apakah distribusi sedang dikirim?",
    "Berapa tagihan BPPD yang belum dibayar?",
  ],
  pendonor: [
    "Apa persyaratan donor darah?",
    "Bagaimana persiapan sebelum donor?",
    "Kapan saya dapat mendaftar kegiatan donor berikutnya?",
  ],
};

export function AiAssistantPage() {
  const { user } = useAuth();
  const [subTab, setSubTab] = useState<"chat" | "inventory" | "demand" | "distribution" | "anomaly" | "report">("chat");
  const [conversations, setConversations] = useState<any[]>([]);
  const [activeConvId, setActiveConvId] = useState<number | undefined>(undefined);
  const [messages, setMessages] = useState<{ sender: string; content: string }[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);

  const [analyticsData, setAnalyticsData] = useState<any>(null);
  const [aiResult, setAiResult] = useState<string>("");
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState("");

  async function loadConversations() {
    const res = await apiFetch<{ conversations: any[] }>("/ai/conversations");
    setConversations(res.conversations);
    if (res.conversations.length > 0 && !activeConvId) {
      setActiveConvId(res.conversations[0].id);
      setMessages(res.conversations[0].messages || []);
    }
  }

  async function loadAnalytics() {
    const res = await apiFetch("/ai/analytics-data");
    setAnalyticsData(res);
  }

  useEffect(() => {
    loadConversations().catch(() => {});
    loadAnalytics().catch(() => {});
  }, []);

  async function sendChat(text: string) {
    if (!text.trim()) return;
    setError("");
    setSending(true);
    const userMsg = text.trim();
    setMessages((prev) => [...prev, { sender: "user", content: userMsg }]);
    setInput("");
    try {
      const res = await apiFetch<{ conversation_id: number; reply: string }>("/ai/chat", {
        method: "POST",
        body: JSON.stringify({ conversation_id: activeConvId, message: userMsg }),
      });
      setActiveConvId(res.conversation_id);
      setMessages((prev) => [...prev, { sender: "assistant", content: res.reply }]);
      loadConversations().catch(() => {});
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  }

  async function runAnalysis(type: "inventory" | "demand" | "expiration" | "distribution" | "anomaly" | "report", extra: any, reportTitle?: string) {
    setError("");
    setAiResult("");
    setAnalyzing(true);
    try {
      const res = await apiFetch<{ content: string }>("/ai/analyze", {
        method: "POST",
        body: JSON.stringify({ analysis_type: type, extra_data: extra, report_title: reportTitle }),
      });
      setAiResult(res.content);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setAnalyzing(false);
    }
  }

  if (!user) return null;
  const isOperational = user.role !== "pendonor";

  // Build Demand Chart arrays from real SQLite historicalDemand
  const months = Array.from(new Set((analyticsData?.historicalDemand || []).map((d: any) => d.bulan))) as string[];
  const demandTotals = months.map((m) =>
    (analyticsData?.historicalDemand || [])
      .filter((d: any) => d.bulan === m)
      .reduce((sum: number, d: any) => sum + Number(d.total_diminta), 0)
  );
  const avgDemand = demandTotals.length ? Math.round(demandTotals.reduce((a, b) => a + b, 0) / demandTotals.length) : 0;

  return (
    <div className="space-y-5">
      {/* AI Guardrail Banner */}
      <div className="flex items-start gap-3 rounded-lg border border-[#E5E5E2] bg-white p-4 text-xs text-[#73777D]">
        <BrainCircuit className="mt-0.5 size-4 shrink-0 text-[#B8202D]" />
        <div>
          <span className="font-semibold text-[#343A40]">Prinsip SELARAS AI (AI assists, humans decide):</span>{" "}
          Asisten AI hanya merangkum data sesuai hak akses Anda, tanpa mengirim identitas pribadi pendonor. Jawaban AI bersifat pendukung keputusan dan wajib diverifikasi oleh petugas berwenang—bukan keputusan klinis atau persetujuan otomatis.
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-1 rounded-lg border border-[#E5E5E2] bg-white p-1">
        <button
          type="button"
          onClick={() => {
            setSubTab("chat");
            setAiResult("");
          }}
          className={`rounded-md px-3 py-1.5 text-xs font-medium ${subTab === "chat" ? "bg-[#B8202D] text-white" : "text-[#73777D]"}`}
        >
          AI Chat Assistant
        </button>
        {isOperational && (
          <>
            <button
              type="button"
              onClick={() => {
                setSubTab("inventory");
                setAiResult("");
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${subTab === "inventory" ? "bg-[#B8202D] text-white" : "text-[#73777D]"}`}
            >
              Analisis Stok & Kedaluwarsa
            </button>
            <button
              type="button"
              onClick={() => {
                setSubTab("demand");
                setAiResult("");
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${subTab === "demand" ? "bg-[#B8202D] text-white" : "text-[#73777D]"}`}
            >
              Prediksi Kebutuhan
            </button>
            <button
              type="button"
              onClick={() => {
                setSubTab("distribution");
                setAiResult("");
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${subTab === "distribution" ? "bg-[#B8202D] text-white" : "text-[#73777D]"}`}
            >
              Rekomendasi Distribusi
            </button>
            <button
              type="button"
              onClick={() => {
                setSubTab("anomaly");
                setAiResult("");
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${subTab === "anomaly" ? "bg-[#B8202D] text-white" : "text-[#73777D]"}`}
            >
              Deteksi Anomali
            </button>
            <button
              type="button"
              onClick={() => {
                setSubTab("report");
                setAiResult("");
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${subTab === "report" ? "bg-[#B8202D] text-white" : "text-[#73777D]"}`}
            >
              AI Report Generator
            </button>
          </>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-md border border-[#F2C7CE] bg-[#FBEAEC] p-3 text-xs text-[#8F1725]">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {subTab === "chat" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-2 lg:col-span-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#343A40]">Pertanyaan Cepat ({user.role})</h3>
              <button
                type="button"
                onClick={() => {
                  setActiveConvId(undefined);
                  setMessages([]);
                }}
                className="text-xs font-medium text-[#B8202D] hover:underline"
              >
                + Sesi Baru
              </button>
            </div>
            <div className="space-y-1.5">
              {ROLE_PROMPTS[user.role].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => sendChat(q)}
                  className="block w-full rounded-md border border-[#E5E5E2] bg-white p-2.5 text-left text-xs text-[#343A40] hover:border-[#B8202D]"
                >
                  {q}
                </button>
              ))}
            </div>

            {conversations.length > 0 && (
              <div className="pt-3">
                <p className="mb-1.5 text-xs font-semibold text-[#73777D]">Riwayat Sesi</p>
                <div className="space-y-1">
                  {conversations.slice(0, 5).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setActiveConvId(c.id);
                        setMessages(c.messages || []);
                      }}
                      className={`block w-full truncate rounded px-2.5 py-1.5 text-left text-xs ${
                        activeConvId === c.id ? "bg-[#FBEAEC] font-medium text-[#8F1725]" : "text-[#73777D] hover:bg-white"
                      }`}
                    >
                      {c.title}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="flex h-[480px] flex-col rounded-lg border border-[#E5E5E2] bg-white lg:col-span-8">
            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {messages.length === 0 ? (
                <div className="py-16 text-center text-xs text-[#73777D]">
                  Ajukan pertanyaan operasional atau edukasi donor sesuai hak akses Anda.
                </div>
              ) : (
                messages.map((m, idx) => (
                  <div key={idx} className={`flex ${m.sender === "user" ? "justify-end" : "justify-start"}`}>
                    <div
                      className={`max-w-[85%] rounded-lg px-4 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                        m.sender === "user"
                          ? "bg-[#B8202D] text-white"
                          : "border border-[#E5E5E2] bg-[#F5F5F3] text-[#343A40]"
                      }`}
                    >
                      {m.content}
                    </div>
                  </div>
                ))
              )}
              {sending && <p className="text-xs text-[#73777D]">SELARAS AI sedang menganalisis data terotorisasi...</p>}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendChat(input);
              }}
              className="flex gap-2 border-t border-[#E5E5E2] p-3"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Tulis pertanyaan Anda untuk SELARAS AI..."
                className="h-9 flex-1 rounded-md border border-[#E5E5E2] px-3 text-xs focus:border-[#B8202D] focus:outline-none"
              />
              <button
                type="submit"
                disabled={sending}
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#B8202D] px-4 text-xs font-medium text-white hover:bg-[#8F1725] disabled:opacity-60"
              >
                <Send className="size-3.5" /> Kirim
              </button>
            </form>
          </div>
        </div>
      )}

      {subTab === "inventory" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={analyzing}
              onClick={() => runAnalysis("inventory", { nearExpiryCount: analyticsData?.nearExpiry?.length || 0 })}
              className="rounded-md bg-[#B8202D] px-4 py-2 text-xs font-medium text-white hover:bg-[#8F1725]"
            >
              {analyzing ? "Menganalisis..." : "Jalankan Analisis Inventaris AI"}
            </button>
            <button
              type="button"
              disabled={analyzing}
              onClick={() => runAnalysis("expiration", { nearExpiryBags: analyticsData?.nearExpiry || [] })}
              className="rounded-md border border-[#E5E5E2] bg-white px-4 py-2 text-xs font-medium text-[#343A40] hover:bg-[#F5F5F3]"
            >
              Evaluasi Risiko Kedaluwarsa (FEFO)
            </button>
          </div>

          <div className="rounded-lg border border-[#E5E5E2] bg-white p-5">
            <h3 className="text-sm font-semibold text-[#343A40]">Kantong Mendekati Kedaluwarsa (&le; 7 Hari)</h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E5E5E2] text-[#73777D]">
                  <tr>
                    <th className="py-2 pr-3">ID Kantong</th>
                    <th className="py-2 pr-3">Unit PMI</th>
                    <th className="py-2 pr-3">Gol · Komponen</th>
                    <th className="py-2 text-right">Sisa Hari</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E2]">
                  {(analyticsData?.nearExpiry || []).map((b: any) => (
                    <tr key={b.bag_code}>
                      <td className="py-2 pr-3 font-mono-tabular font-semibold text-[#B8202D]">{b.bag_code}</td>
                      <td className="py-2 pr-3">{b.pmi_unit_name}</td>
                      <td className="py-2 pr-3 font-mono-tabular">{b.golongan_darah} · {b.komponen_darah}</td>
                      <td className="py-2 text-right font-mono-tabular font-semibold text-[#8F1725]">{b.sisa_hari} hari</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subTab === "demand" && (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-lg border border-[#E5E5E2] bg-white p-4">
              <p className="text-xs text-[#73777D]">Rata-rata Historis Bulanan</p>
              <p className="mt-1 font-mono-tabular text-2xl font-bold text-[#343A40]">{avgDemand} kantong</p>
            </div>
            <div className="rounded-lg border border-[#E5E5E2] bg-white p-4">
              <p className="text-xs text-[#73777D]">Estimasi Kebutuhan Periode Berikutnya</p>
              <p className="mt-1 font-mono-tabular text-2xl font-bold text-[#B8202D]">{Math.max(avgDemand, Math.round(avgDemand * 1.1))} kantong</p>
              <p className="mt-0.5 text-[11px] text-[#73777D]">Estimasi (bukan kepastian) · Kepercayaan: Moderat</p>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-[#E5E5E2] bg-white p-4">
              <p className="text-xs text-[#73777D]">Faktor: Riwayat permintaan & tren bulanan</p>
              <button
                type="button"
                disabled={analyzing}
                onClick={() => runAnalysis("demand", { months, demandTotals, estimatedNext: Math.round(avgDemand * 1.1) })}
                className="shrink-0 rounded-md bg-[#B8202D] px-3 py-2 text-xs font-medium text-white"
              >
                {analyzing ? "Memproses..." : "Analisis Prediksi AI"}
              </button>
            </div>
          </div>

          <ChartCard
            title="Grafik Historis Permintaan Darah & Estimasi Periode Berikutnya"
            subtitle="Data historis dihitung langsung dari catatan blood_requests SQLite"
            type="line"
            labels={[...months, "Estimasi Berikutnya"]}
            datasets={[
              {
                label: "Jumlah Kantong Diminta",
                data: [...demandTotals, Math.round(avgDemand * 1.1)],
                color: "#B8202D",
              },
            ]}
          />
        </div>
      )}

      {subTab === "distribution" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-lg border border-[#E5E5E2] bg-white p-4">
            <p className="text-xs text-[#73777D]">Permintaan terbuka siap dievaluasi untuk rekomendasi distribusi FEFO (persetujuan tetap oleh petugas).</p>
            <button
              type="button"
              disabled={analyzing}
              onClick={() => runAnalysis("distribution", { openRequests: analyticsData?.openRequestsForDist || [] })}
              className="rounded-md bg-[#B8202D] px-4 py-2 text-xs font-medium text-white"
            >
              {analyzing ? "Menyusun..." : "Buat Rekomendasi Distribusi AI"}
            </button>
          </div>
          <div className="rounded-lg border border-[#E5E5E2] bg-white p-5">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E5E5E2] text-[#73777D]">
                <tr>
                  <th className="py-2 pr-3">No. Permintaan</th>
                  <th className="py-2 pr-3">Rumah Sakit</th>
                  <th className="py-2 pr-3">Kebutuhan</th>
                  <th className="py-2">Urgensi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E5E2]">
                {(analyticsData?.openRequestsForDist || []).map((r: any, idx: number) => (
                  <tr key={idx}>
                    <td className="py-2 pr-3 font-mono-tabular font-semibold">{r.request_number}</td>
                    <td className="py-2 pr-3">{r.hospital_name}</td>
                    <td className="py-2 pr-3 font-mono-tabular">{r.golongan_darah} {r.komponen_darah} ({r.jumlah_diminta})</td>
                    <td className="py-2"><StatusBadge status={r.urgensi} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === "anomaly" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-lg border border-[#E5E5E2] bg-white p-4">
            <p className="text-xs text-[#73777D]">AI menandai anomali suhu, koreksi stok, dan pembayaran gagal untuk ditindaklanjuti manusia.</p>
            <button
              type="button"
              disabled={analyzing}
              onClick={() => runAnalysis("anomaly", analyticsData?.anomalies || {})}
              className="rounded-md bg-[#B8202D] px-4 py-2 text-xs font-medium text-white"
            >
              {analyzing ? "Memindai..." : "Analisis Anomali Operasional AI"}
            </button>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-lg border border-[#E5E5E2] bg-white p-4 text-xs">
              <h4 className="font-semibold text-[#8F1725]">Penyimpangan Suhu ({analyticsData?.anomalies?.temperatureExcursions?.length || 0})</h4>
              <div className="mt-2 space-y-1.5">
                {(analyticsData?.anomalies?.temperatureExcursions || []).map((t: any, i: number) => (
                  <p key={i} className="font-mono-tabular text-[#343A40]">{t.location_label}: {t.temperature_c}°C ({t.status})</p>
                ))}
              </div>
            </div>
            <div className="rounded-lg border border-[#E5E5E2] bg-white p-4 text-xs">
              <h4 className="font-semibold text-[#9A6E1C]">Koreksi & Karantina Stok ({analyticsData?.anomalies?.manualAdjustments?.length || 0})</h4>
              <div className="mt-2 space-y-1.5">
                {(analyticsData?.anomalies?.manualAdjustments || []).map((m: any, i: number) => (
                  <p key={i} className="text-[#343A40]"><span className="font-mono-tabular">{m.bag_code}</span>: {m.alasan}</p>
                ))}
              </div>
            </div>
            <div className="rounded-lg border border-[#E5E5E2] bg-white p-4 text-xs">
              <h4 className="font-semibold text-[#343A40]">Pembayaran Gagal/Expire ({analyticsData?.anomalies?.failedOrMultiplePayments?.length || 0})</h4>
              <div className="mt-2 space-y-1.5">
                {(analyticsData?.anomalies?.failedOrMultiplePayments || []).map((p: any, i: number) => (
                  <p key={i} className="font-mono-tabular">{p.invoice_number} · {formatRupiah(p.amount)} ({p.status})</p>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {subTab === "report" && (
        <div className="rounded-lg border border-[#E5E5E2] bg-white p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#343A40]">AI Report Generator (Siap Review & Ekspor PDF)</h3>
          <div className="flex flex-wrap gap-2">
            {[
              "Ringkasan Stok & Kedaluwarsa Darah",
              "Laporan Permintaan & Distribusi Rumah Sakit",
              "Laporan Keuangan BPPD",
              "Ringkasan Aktivitas Operasional Terpadu",
            ].map((title) => (
              <button
                key={title}
                type="button"
                disabled={analyzing}
                onClick={() => runAnalysis("report", analyticsData || {}, title)}
                className="rounded-md border border-[#E5E5E2] bg-[#F5F5F3] px-3 py-2 text-xs font-medium text-[#343A40] hover:border-[#B8202D]"
              >
                Susun: {title}
              </button>
            ))}
          </div>
        </div>
      )}

      {aiResult && (
        <div className="rounded-lg border border-[#E5E5E2] bg-white p-6">
          <div className="flex items-center justify-between border-b border-[#E5E5E2] pb-3">
            <h3 className="text-sm font-semibold text-[#B8202D]">Hasil Analisis SELARAS AI (Untuk Verifikasi Petugas)</h3>
            <button
              type="button"
              onClick={() =>
                exportTableReportPdf(
                  "Ringkasan Analisis SELARAS AI",
                  `Disusun untuk ${user.nama} (${user.role})`,
                  ["Ringkasan Analisis AI"],
                  [[aiResult]],
                  `selaras-ai-report-${Date.now()}`
                )
              }
              className="inline-flex items-center gap-1.5 rounded border border-[#E5E5E2] px-3 py-1.5 text-xs font-medium text-[#343A40] hover:bg-[#F5F5F3]"
            >
              <Download className="size-3.5" /> Ekspor ke PDF
            </button>
          </div>
          <div className="mt-4 whitespace-pre-wrap text-xs leading-relaxed text-[#343A40]">{aiResult}</div>
          <p className="mt-4 border-t border-[#E5E5E2] pt-3 text-[11px] text-[#73777D]">
            Catatan: Jawaban AI dapat mengandung kekeliruan estimasi; verifikasi ulang dengan catatan resmi sebelum pengambilan keputusan.
          </p>
        </div>
      )}
    </div>
  );
}
