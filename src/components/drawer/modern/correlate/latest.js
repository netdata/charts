import {
  getSparklineBatchAttributes,
  getSparklineBatchDimensions,
  getSparklineDataFetcher,
  getSparklineInputs,
} from "../../correlate/sparklineData"
import { formatLatest } from "../../valueFormat"

const loadRow = async (chart, fetchSeries, row, latest) => {
  const item = row.original
  const siblings = item.searchSiblings || row.getParentRow?.()?.original.children || [item]
  const attrs = getSparklineBatchAttributes(
    chart,
    getSparklineBatchDimensions(item, siblings),
    getSparklineInputs(chart)
  )

  try {
    const series = await fetchSeries(attrs)
    latest.set(item.rowId, formatLatest(chart, series.get(item.dimension)))
  } catch {
    latest.set(item.rowId, "-")
  }
}

export const loadLatest = async (chart, rows, latest) => {
  const fetchSeries = getSparklineDataFetcher(chart)

  await Promise.all(
    rows
      .filter(row => row.original.kind === "dimension")
      .map(row => loadRow(chart, fetchSeries, row, latest))
  )
}
