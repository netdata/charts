import { getChange } from "../summary"
import { valueString } from "../../valueFormat"
import { formatChange } from "../../format"

const header = ["Period", "Min total", "Avg total", "Max total", "Change in Avg total"]
const statKeys = ["min", "avg", "max"]

const escapeCell = text => (/[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text)

const getChangeText = (chart, period, base) => {
  if (period.isBase || !base?.stats || !period.stats) return ""

  const change = getChange(base.stats.avg, period.stats.avg)

  return change ? formatChange(chart, change.percent, { ascii: true }) : ""
}

export const getCompareText = (chart, periods, dimensionId) => {
  const base = periods.find(({ isBase }) => isBase)

  const rows = periods.map(period => [
    period.isBase ? `${period.label} (reference)` : period.label,
    ...statKeys.map(key =>
      period.stats?.[key] == null
        ? ""
        : valueString(chart, period.stats[key], { valueKey: key, dimensionId })
    ),
    getChangeText(chart, period, base),
  ])

  return [header, ...rows].map(row => row.map(escapeCell).join(",")).join("\n")
}
