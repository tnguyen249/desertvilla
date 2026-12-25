export interface VietQrConfig {
  bankBin: string;
  accountNo: string;
  accountName: string;
  isConfigured: boolean;
}

export function getVietQrConfig(): VietQrConfig {
  const bankBin = (process.env.NEXT_PUBLIC_VIETQR_BANK_BIN ?? "").trim();
  const accountNo = (process.env.NEXT_PUBLIC_VIETQR_ACCOUNT_NO ?? "").trim();
  const accountName = (
    process.env.NEXT_PUBLIC_VIETQR_ACCOUNT_NAME ?? "DESERTVILLA"
  ).trim();

  return {
    bankBin,
    accountNo,
    accountName,
    isConfigured: Boolean(bankBin && accountNo),
  };
}

/**
 * Tạo đường dẫn ảnh QR chuyển khoản theo chuẩn VietQR (img.vietqr.io).
 * Tự động điền đúng số tiền còn lại và nội dung chuyển khoản = mã đặt phòng.
 */
export function buildVietQrUrl(params: {
  amount: number;
  bookingCode: string;
}): string | null {
  const cfg = getVietQrConfig();
  if (!cfg.isConfigured) return null;

  const safeAmount = Math.max(0, Math.round(params.amount));
  const addInfo = `DesertVilla ${params.bookingCode}`;
  const qs = new URLSearchParams({
    amount: String(safeAmount),
    addInfo,
    accountName: cfg.accountName,
  });

  return `https://img.vietqr.io/image/${encodeURIComponent(cfg.bankBin)}-${encodeURIComponent(cfg.accountNo)}-compact2.png?${qs.toString()}`;
}
