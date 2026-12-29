/**
 * Pre-build script: forgets the responses Next.js saved in earlier builds.
 *
 * Next.js keeps `fetch` responses in `.next/cache/fetch-cache` and reuses them
 * in the next build, so the site would keep linking to an old release. Within
 * one build the pages still share the response.
 */
import { rmSync } from "node:fs";

rmSync(new URL("../.next/cache/fetch-cache", import.meta.url), { recursive: true, force: true });
