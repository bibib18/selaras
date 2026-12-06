import { BAG_STATUS_LABELS } from "../../shared/blood";

const TONE_MAP: Record<string, string> = {
  // Green / Positive
  darah_tersedia: "bg-[#EEF4F0] text-[#527A63] border-[#D3E3D8]",
  settlement: "bg-[#EEF4F0] text-[#527A63] border-[#D3E3D8]",
  Completed: "bg-[#EEF4F0] text-[#527A63] border-[#D3E3D8]",
  Received: "bg-[#EEF4F0] text-[#527A63] border-[#D3E3D8]",
  Approved: "bg-[#EEF4F0] text-[#527A63] border-[#D3E3D8]",
  penerimaan_rs: "bg-[#EEF4F0] text-[#527A63] border-[#D3E3D8]",
  digunakan: "bg-[#EEF4F0] text-[#527A63] border-[#D3E3D8]",
  aktif: "bg-[#EEF4F0] text-[#527A63] border-[#D3E3D8]",
  selesai: "bg-[#EEF4F0] text-[#527A63] border-[#D3E3D8]",
  lolos: "bg-[#EEF4F0] text-[#527A63] border-[#D3E3D8]",
  lolos_donor: "bg-[#EEF4F0] text-[#527A63] border-[#D3E3D8]",
  normal: "bg-[#EEF4F0] text-[#527A63] border-[#D3E3D8]",
  published: "bg-[#EEF4F0] text-[#527A63] border-[#D3E3D8]",

  // Amber / Warning / In Progress
  warning: "bg-[#FBF5EA] text-[#9A6E1C] border-[#EFE0BF]",
  pending: "bg-[#FBF5EA] text-[#9A6E1C] border-[#EFE0BF]",
  unpaid: "bg-[#FBF5EA] text-[#9A6E1C] border-[#EFE0BF]",
  Submitted: "bg-[#FBF5EA] text-[#9A6E1C] border-[#EFE0BF]",
  "Under Review": "bg-[#FBF5EA] text-[#9A6E1C] border-[#EFE0BF]",
  Preparing: "bg-[#FBF5EA] text-[#9A6E1C] border-[#EFE0BF]",
  "In Transit": "bg-[#FBF5EA] text-[#9A6E1C] border-[#EFE0BF]",
  pemeriksaan_lab: "bg-[#FBF5EA] text-[#9A6E1C] border-[#EFE0BF]",
  pengolahan_komponen: "bg-[#FBF5EA] text-[#9A6E1C] border-[#EFE0BF]",
  penyimpanan: "bg-[#FBF5EA] text-[#9A6E1C] border-[#EFE0BF]",
  persiapan_distribusi: "bg-[#FBF5EA] text-[#9A6E1C] border-[#EFE0BF]",
  pengiriman: "bg-[#FBF5EA] text-[#9A6E1C] border-[#EFE0BF]",
  menunggu_checkin: "bg-[#FBF5EA] text-[#9A6E1C] border-[#EFE0BF]",
  checked_in: "bg-[#FBF5EA] text-[#9A6E1C] border-[#EFE0BF]",
  mendesak: "bg-[#FBF5EA] text-[#9A6E1C] border-[#EFE0BF]",

  // Deep Crimson / Critical / Rejected
  critical: "bg-[#FBEAEC] text-[#8F1725] border-[#F2C7CE]",
  darurat: "bg-[#FBEAEC] text-[#8F1725] border-[#F2C7CE]",
  karantina: "bg-[#FBEAEC] text-[#8F1725] border-[#F2C7CE]",
  kedaluwarsa: "bg-[#FBEAEC] text-[#8F1725] border-[#F2C7CE]",
  rusak: "bg-[#FBEAEC] text-[#8F1725] border-[#F2C7CE]",
  Rejected: "bg-[#FBEAEC] text-[#8F1725] border-[#F2C7CE]",
  failed: "bg-[#FBEAEC] text-[#8F1725] border-[#F2C7CE]",
  expired: "bg-[#FBEAEC] text-[#8F1725] border-[#F2C7CE]",
  expire: "bg-[#FBEAEC] text-[#8F1725] border-[#F2C7CE]",
  tidak_lolos: "bg-[#FBEAEC] text-[#8F1725] border-[#F2C7CE]",
};

const EXTRA_LABELS: Record<string, string> = {
  menunggu_checkin: "Menunggu Check-in",
  checked_in: "Sudah Check-in",
  lolos_donor: "Lolos Dokter (Siap Aftap)",
  tidak_lolos: "Ditolak Dokter",
  selesai: "Selesai",
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const cls = TONE_MAP[status] || "bg-[#F5F5F3] text-[#343A40] border-[#E5E5E2]";
  const text = label || BAG_STATUS_LABELS[status] || EXTRA_LABELS[status] || status;
  return (
    <span className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${cls}`}>
      {text}
    </span>
  );
}
