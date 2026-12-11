/** "$0.42", "<$0.01" for sub-cent amounts, undefined (never "$0.00") without cost. */
export function formatCostUsdLabel(usd: number | null | undefined): string | undefined {
  if (typeof usd !== "number" || !Number.isFinite(usd) || usd <= 0) return undefined;
  return usd < 0.01 ? "<$0.01" : `$${usd.toFixed(2)}`;
}

export function formatCostCentsLabel(cents: number | null | undefined): string | undefined {
  return typeof cents === "number" ? formatCostUsdLabel(cents / 100) : undefined;
}

/** Cost a run reported in its usage (`usageJson.costUsd`), as a label. */
export function runCostLabel(usageJson: Record<string, unknown> | null | undefined): string | undefined {
  const costUsd = usageJson?.costUsd;
  return typeof costUsd === "number" ? formatCostUsdLabel(costUsd) : undefined;
}
