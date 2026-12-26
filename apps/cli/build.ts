const fallback = "http://localhost:3000";
const raw = process.env.WORK_REPORTS_DEFAULT_API_URL?.trim();
const defaultApiUrl = (raw || fallback).replace(/\/+$/, "");

const result = await Bun.build({
  entrypoints: ["src/index.ts"],
  outdir: "dist",
  target: "node",
  format: "esm",
  packages: "external",
  define: {
    "process.env.WORK_REPORTS_BUILD_API_URL": JSON.stringify(defaultApiUrl),
  },
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}

console.log(`built with default API URL: ${defaultApiUrl}`);
