// Apply the installer defaults before the desktop and sidecar modules read their flags.
for (const key of Object.keys(process.env)) {
  if (key.startsWith("OPENCODE_") || key.startsWith("OTEL_")) delete process.env[key]
}
process.env.OPENCODE_WORKBENCH_DISTRIBUTION = "1"
