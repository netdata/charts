import { useEffect, useMemo } from "react"
import { useChart, useAttributeValue, useDrawerAction } from "@/components/provider"
import { fetchComparisonData } from "./dataFetcher"
import { getComparedUnits, getSharedUnit } from "@/helpers/statistics"
import { calculateStats, calculateComparisons, blankStats } from "./calculations"

export default () => {
  const chart = useChart()
  const rawPeriods = useAttributeValue("comparePeriods")
  const loading = useAttributeValue("compareLoading")
  const error = useAttributeValue("compareError")

  const drawerAction = useDrawerAction()
  const tab = useAttributeValue("drawer.tab")
  const overlays = useAttributeValue("overlays")
  const customPeriods = useAttributeValue("customPeriods", [])
  const mainLoaded = useAttributeValue("loaded")
  const mainLoading = useAttributeValue("loading")
  const mainError = useAttributeValue("error")
  const legendSelection = useAttributeValue("selectedLegendDimensions")

  const { periods, dimensionId, mixedUnits } = useMemo(() => {
    if (!rawPeriods?.length) return { periods: [], dimensionId: undefined, mixedUnits: false }

    const visibleIds = chart.getDimensionIds().length ? chart.getVisibleDimensionIds() : null
    const comparable =
      getSharedUnit(getComparedUnits(chart, chart.getVisibleDimensionIds())) !== null
    const baseHighlightRange = tab === "selectedArea" ? overlays?.highlight?.range : null

    const periodsWithStats = rawPeriods.map(period => {
      let highlightRange = baseHighlightRange

      if (baseHighlightRange && !period.isBase) {
        const basePeriod = rawPeriods.find(p => p.isBase)
        if (basePeriod) {
          const timeOffset = basePeriod.after - period.after
          highlightRange = [baseHighlightRange[0] - timeOffset, baseHighlightRange[1] - timeOffset]
        }
      }

      const [after, before] = highlightRange || [period.after, period.before]

      const stats = period.payload
        ? calculateStats(period.payload, highlightRange, visibleIds)
        : null

      return {
        ...period,
        ...(period.isBase && { label: baseHighlightRange ? "Selection" : "Window" }),
        interval: { after, before },
        stats: stats && !comparable ? blankStats(stats) : stats,
      }
    })

    return {
      periods: calculateComparisons(periodsWithStats),
      dimensionId: visibleIds?.[0],
      mixedUnits: !comparable,
    }
  }, [rawPeriods, tab, overlays?.highlight?.range, legendSelection])

  useEffect(() => {
    if (drawerAction !== "compare" && drawerAction !== "overview") return
    if (!chart) return

    const fetchData = async () => {
      if (!chart.getAttribute("loaded")) return
      if (chart.getAttribute("loading") || chart.getAttribute("error")) return

      try {
        await fetchComparisonData(chart)
      } catch (err) {
        if (err.name === "AbortError") return
        console.error("Failed to fetch comparison data:", err)
      }
    }

    if (mainLoaded && !mainLoading && !mainError) fetchData()

    const unsubscribe = chart.on("successFetch", fetchData)

    return unsubscribe
  }, [drawerAction, customPeriods, mainLoaded, mainLoading, mainError])

  return { periods, dimensionId, mixedUnits, loading, error }
}
