/** Error whose message is safe to show to users. */
export class AppError extends Error {
  constructor(
    message: string,
    public status = 400,
    public code = "bad_request",
    public hint?: string,
  ) {
    super(message);
  }
}

export class ProviderError extends AppError {
  constructor(
    public provider: string,
    message: string,
    public providerStatus?: number,
    public retryable = false,
    public retryAfterMs?: number,
    hint?: string,
  ) {
    super(message, providerStatus === 429 ? 429 : 502, "provider_error", hint);
  }
}

export const unauthorized = () => new AppError("Please sign in.", 401, "unauthorized");
export const notFound = (what = "Resource") => new AppError(`${what} not found.`, 404, "not_found");

const SECRET_PATTERNS = [/sk-[A-Za-z0-9_-]{8,}/g, /Bearer\s+[A-Za-z0-9._-]+/gi, /api[-_]?key["':=\s]+[A-Za-z0-9._-]{8,}/gi];

export function redact(text: string): string {
  let out = text;
  for (const p of SECRET_PATTERNS) out = out.replace(p, "[redacted]");
  for (const k of ["OPENROUTER_API_KEY", "SARVAM_API_KEY", "STORAGE_SECRET_ACCESS_KEY"]) {
    const v = process.env[k];
    if (v && v.length > 6) out = out.split(v).join("[redacted]");
  }
  return out;
}

export function userMessage(err: unknown): string {
  if (err instanceof AppError) return redact(err.message);
  return "Something went wrong on our side. Please try again.";
}
