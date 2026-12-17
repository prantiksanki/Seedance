import { authed } from "@/lib/api";
import { env } from "@/lib/env";
import { videoProvider } from "@/lib/providers/registry";

export const GET = authed(async () => {
  const provider = videoProvider();
  if (!provider.isConfigured()) {
    return { configured: false, defaultModel: env().DEFAULT_VIDEO_MODEL, models: [], message: "OPENROUTER_API_KEY is not set on the server." };
  }
  const models = await provider.getCapabilities();
  return { configured: true, defaultModel: env().DEFAULT_VIDEO_MODEL, models };
});
