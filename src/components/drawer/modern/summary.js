import { getAnomalySummary, isRowInRange } from "@/components/modern/anomaly"
import { getShares, siblingsMixUnits } from "./drillDown/shares"
import { summarise } from "./correlate/summary"

const isNumber = value => typeof value === "number" && Number.isFinite(value)

export const getPeak = (chart, range) => {
  const { all = [] } = chart.getPayload()
  const ids = chart.getVisibleDimensionIds()
  const abs = chart.getAttribute("abs")
  let peak = null

  all.forEach((row, index) => {
    if (!isRowInRange(row, range)) return

    ids.forEach(id => {
      const value = chart.getDimensionValue(id, index, { abs, allowNull: true })
      if (!isNumber(value)) return
      if (peak && value <= peak.value) return
      peak = { value, id, row: index, timestamp: row[0] }
    })
  })

  return peak
}

export const getAnomalyPeak = (chart, range) => {
  const { peak, periods, peakRow } = getAnomalySummary(chart, range)
  if (!periods || peakRow < 0) return null

  return { rate: peak, periods, row: peakRow, timestamp: chart.getPayload().all[peakRow][0] }
}

export const getPeakTarget = (chart, range) => {
  const anomaly = getAnomalyPeak(chart, range)

  return { anomaly, peak: anomaly ? null : getPeak(chart, range) }
}

const paddingShare = 0.04

export const getRangeAround = (chart, timestamp) => {
  const { all = [] } = chart.getPayload()
  if (!all.length) return null

  const first = Math.floor(all[0][0] / 1000)
  const last = Math.ceil(all[all.length - 1][0] / 1000)
  const step = (last - first) / Math.max(1, all.length - 1)
  const padding = Math.max(step * 2, (last - first) * paddingShare)
  const at = timestamp / 1000

  return [Math.max(first, Math.floor(at - padding)), Math.min(last, Math.ceil(at + padding))]
}

export const getChange = (now, then) => {
  if (!isNumber(now) || !isNumber(then)) return null

  return { percent: then === 0 ? null : ((now - then) / Math.abs(then)) * 100, now, then }
}

export const getChanges = periods => {
  const base = periods.find(period => period.isBase)
  if (!isNumber(base?.stats?.avg)) return []

  return periods.reduce((changes, { id, label, isBase, stats }) => {
    const change = !isBase && getChange(base.stats.avg, stats?.avg)

    return change ? [...changes, { id, label, ...change }] : changes
  }, [])
}

const firstSplit = rows =>
  rows.length === 1 && rows[0].children?.length ? firstSplit(rows[0].children) : rows

export const contributorsMixUnits = (tree = [], chart) => siblingsMixUnits(firstSplit(tree), chart)

export const getTopContributors = (tree = [], limit = 3, levels = [], chart) => {
  if (contributorsMixUnits(tree, chart)) return []

  const rows = firstSplit(tree).filter(row => isNumber(row.contribution))
  const shares = getShares(rows)
  if (!shares.some(Boolean)) return []

  return rows
    .map((row, index) => ({ row, share: shares[index] }))
    .sort((a, b) => Math.abs(b.row.contribution) - Math.abs(a.row.contribution))
    .slice(0, limit)
    .map(({ row: { id, label, anomalyRate = 0, groupedBy, level = 0 }, share }) => ({
      id,
      label,
      share,
      anomalyRate,
      groupedBy,
      level: levels[level],
    }))
}

const wasActive = ({ timeframeAvg, baselineAvg }) =>
  isNumber(timeframeAvg) && !!baselineAvg && isNumber(baselineAvg)

export const getTopRelated = (groups = [], limit = 3) =>
  groups
    .map(({ context, contextName, count, children }) => {
      const { strongest } = summarise({ children: children.filter(wasActive) })

      return (
        strongest && {
          context,
          label: contextName || context,
          percentChange: strongest.percentChange,
          nodeId: strongest.nodeId,
          count,
        }
      )
    })
    .filter(Boolean)
    .slice(0, limit)
