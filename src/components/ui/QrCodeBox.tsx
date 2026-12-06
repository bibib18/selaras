import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { Html5Qrcode } from "html5-qrcode";
import { Camera, CameraOff, Search } from "lucide-react";

export function QrCodeDisplay({ value, size = 140, caption }: { value: string; size?: number; caption?: string }) {
  const [dataUrl, setDataUrl] = useState<string>("");

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value, {
      width: size,
      margin: 1,
      color: { dark: "#343A40", light: "#FFFFFF" },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [value, size]);

  return (
    <div className="inline-flex flex-col items-center gap-2 rounded-lg border border-[#E5E5E2] bg-white p-3">
      {dataUrl ? (
        <img src={dataUrl} alt={`QR Code ${caption || value}`} width={size} height={size} className="block" />
      ) : (
        <div style={{ width: size, height: size }} className="animate-pulse rounded bg-[#F5F5F3]" />
      )}
      {caption && <span className="font-mono-tabular text-xs font-medium text-[#343A40]">{caption}</span>}
    </div>
  );
}

export function QrScannerBox({
  onScan,
  placeholder = "Masukkan kode kantong (SLR-2026-000001) atau registrasi (REG-...)",
}: {
  onScan: (code: string) => void;
  placeholder?: string;
}) {
  const [manualCode, setManualCode] = useState("");
  const [cameraActive, setCameraActive] = useState(false);
  const [camError, setCamError] = useState("");
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const regionId = useRef(`qr-reader-${Math.random().toString(36).slice(2, 8)}`);

  async function stopCamera() {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch {
        // ignore stop errors
      }
      scannerRef.current = null;
    }
    setCameraActive(false);
  }

  async function startCamera() {
    setCamError("");
    try {
      const instance = new Html5Qrcode(regionId.current);
      scannerRef.current = instance;
      setCameraActive(true);
      await instance.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          onScan(decodedText);
          stopCamera();
        },
        () => {}
      );
    } catch {
      setCameraActive(false);
      setCamError("Kamera tidak tersedia atau izin ditolak. Gunakan pencarian kode manual di sebelah.");
    }
  }

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!manualCode.trim()) return;
    onScan(manualCode.trim());
  }

  return (
    <div className="rounded-lg border border-[#E5E5E2] bg-white p-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <form onSubmit={handleSubmit} className="flex flex-1 gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#73777D]" />
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder={placeholder}
              className="h-10 w-full rounded-md border border-[#E5E5E2] bg-white pr-3 pl-9 font-mono-tabular text-sm text-[#343A40] placeholder:font-sans placeholder:text-[#73777D] focus:border-[#B8202D] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="h-10 shrink-0 rounded-md bg-[#B8202D] px-4 text-sm font-medium whitespace-nowrap text-white transition-colors hover:bg-[#8F1725]"
          >
            Lacak / Pindai
          </button>
        </form>

        <button
          type="button"
          onClick={cameraActive ? stopCamera : startCamera}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-md border border-[#E5E5E2] bg-[#F5F5F3] px-4 text-sm font-medium whitespace-nowrap text-[#343A40] transition-colors hover:bg-[#E5E5E2]"
        >
          {cameraActive ? <CameraOff className="size-4" /> : <Camera className="size-4" />}
          {cameraActive ? "Tutup Kamera" : "Scan Kamera QR"}
        </button>
      </div>

      {camError && <p className="mt-2 text-xs text-[#8F1725]">{camError}</p>}
      <div id={regionId.current} className={cameraActive ? "mt-3 max-w-sm overflow-hidden rounded-md border border-[#E5E5E2]" : "hidden"} />
    </div>
  );
}
