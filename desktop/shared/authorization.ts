export type AuthorizationWait = {
  provider: string;
  scopes: string[];
  url: string;
  qr?: string;
};

export function larkVerificationUrl(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 4096) return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      /(^|\.)(feishu\.cn|larksuite\.com)$/.test(url.hostname)
    );
  } catch {
    return false;
  }
}
