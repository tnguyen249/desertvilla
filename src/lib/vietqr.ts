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
 * Tạo đường dẫn ảnh QR chuyển khoản động theo chuẩn VietQR (img.vietqr.io).
 * Tự động điền đúng số tiền và nội dung chuyển khoản = mã phòng + mã hóa đơn/đặt phòng
 * để tiền chảy thẳng về tài khoản chủ khách sạn và dễ đối soát.
 */
export function buildVietQrUrl(params: {
  amount: number;
  bookingCode: string;
  roomNumber?: string;
}): string | null {
  const cfg = getVietQrConfig();
  if (!cfg.isConfigured) return null;

  const safeAmount = Math.max(0, Math.round(params.amount));
  const roomPart = params.roomNumber?.trim()
    ? `P${params.roomNumber.trim()} `
    : "";
  const addInfo = `DV ${roomPart}${params.bookingCode}`.trim();
  const qs = new URLSearchParams({
    amount: String(safeAmount),
    addInfo,
    accountName: cfg.accountName,
  });

  return `https://img.vietqr.io/image/${encodeURIComponent(cfg.bankBin)}-${encodeURIComponent(cfg.accountNo)}-compact2.png?${qs.toString()}`;
}
