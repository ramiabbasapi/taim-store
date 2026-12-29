import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Keep the existing Next.js App Router application on the supported OpenNext adapter.
// Persistent ISR caching can be enabled later after provisioning an R2/KV cache binding.
export default defineCloudflareConfig();
