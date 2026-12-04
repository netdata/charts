import { calculateAllStats } from "@/helpers/statistics"

const getColumns = ({ data, dimensionIds: columnIds = [] }, dimensionIds) => {
  if (!dimensionIds) return Array.from({ length: (data[0]?.length || 1) - 1 }, (_, i) => i + 1)

  const ids = new Set(dimensionIds)
  return columnIds.reduce((columns, id, index) => {
    if (ids.has(id)) columns.push(index + 1)
    return columns
  }, [])
}

export const calculateStats = (payload, highlightRange = null, dimensionIds = null) => {
  if (!payload?.data?.length) return null

  const { data, viewUpdateEvery = 1 } = payload
  const columns = getColumns(payload, dimensionIds)

  const filteredData = highlightRange
    ? data.filter(row => {
        const timestamp = row[0]
        const highlightStart = highlightRange[0] * 1000
        const highlightEnd = highlightRange[1] * 1000
        return timestamp >= highlightStart && timestamp <= highlightEnd
      })
    : data

  if (!filteredData.length) return null

  const values = filteredData.reduce((acc, row) => {
    const dims = columns
      .map(column => row[column])
      .filter(val => val !== null && !isNaN(val) && isFinite(val))
    if (dims.length) acc.push(dims.reduce((a, b) => a + Math.abs(b), 0))
    return acc
  }, [])

  if (!values.length) return null

  const dimensions = columns.length
  const stats = calculateAllStats(values, viewUpdateEvery)

  return {
    ...stats,
    points: filteredData.length,
    dimensions,
  }
}

export const blankStats = ({ points, dimensions }) => ({ points, dimensions })

export const calculatePercentageChange = (current, base) => {
  if (current == null || base == null) return null

  if (base === 0) {
    return {
      value: 0,
      direction: "neutral",
      formatted: "0.0%",
    }
  }

  const change = ((current - base) / Math.abs(base)) * 100
  return {
    value: Math.abs(change),
    direction: !change ? "neutral" : change > 0 ? "up" : "down",
    formatted: `${Math.abs(change).toFixed(1)}%`,
  }
}

const SYNTHETIC_LABELS = new Set(["ANOMALY_RATE", "ANNOTATIONS"])

export const extractDimensionValues = (payload, rowIndex = -1) => {
  if (!payload?.data?.length || !Array.isArray(payload.labels)) return null
  const { data, labels } = payload
  const idx = rowIndex < 0 ? data.length + rowIndex : rowIndex
  const row = data[idx]
  if (!row) return null

  const bag = {}
  for (let i = 1; i < labels.length; i++) {
    const label = labels[i]
    if (SYNTHETIC_LABELS.has(label)) continue
    const value = row[i]
    if (value == null) continue
    bag[label] = Number(value) || 0
  }
  return bag
}

export const calculateComparisons = periods => {
  const base = periods.find(p => p.isBase)
  if (!base?.stats) return periods

  return periods.map(period => {
    if (period.isBase || !period.stats) return period

    return {
      ...period,
      changes: {
        min: calculatePercentageChange(period.stats.min, base.stats.min),
        avg: calculatePercentageChange(period.stats.avg, base.stats.avg),
        max: calculatePercentageChange(period.stats.max, base.stats.max),
        median: calculatePercentageChange(period.stats.median, base.stats.median),
        stddev: calculatePercentageChange(period.stats.stddev, base.stats.stddev),
        p95: calculatePercentageChange(period.stats.p95, base.stats.p95),
        range: calculatePercentageChange(period.stats.range, base.stats.range),
        volume: calculatePercentageChange(period.stats.volume, base.stats.volume),
      },
    }
  })
}
