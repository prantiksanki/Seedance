import pino from "pino";

export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  redact: {
    paths: ["*.apiKey", "*.password", "headers.authorization", 'headers["api-subscription-key"]', "*.token"],
    censor: "[redacted]",
  },
});
