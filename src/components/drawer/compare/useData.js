import { useEffect, useMemo } from "react"
import {
  useChart,
  useAttributeValue,
  useDrawerAction,
  useForceUpdate,
  useImmediateListener,
  useVisibleDimensionIds,
} from "@/components/provider"
import { compareRequestAttributes, fetchComparisonData, getCompareRequestKey } from "./dataFetcher"
import { getComparedUnits, getSharedUnit } from "@/helpers/statistics"
import { calculateStats, calculateComparisons, blankStats } from "./calculations"

export const mixedUnitsNote = "Select dimensions with the same unit to compare."

export default () => {
  const chart = useChart()
  const storedPeriods = useAttributeValue("comparePeriods")
  const storedKey = useAttributeValue("compareKey")
  const compareLoading = useAttributeValue("compareLoading")
  const error = useAttributeValue("compareError")

  const drawerAction = useDrawerAction()
  const tab = useAttributeValue("drawer.tab")
  const overlays = useAttributeValue("overlays")
  const customPeriods = useAttributeValue("customPeriods", [])
  const mainLoaded = useAttributeValue("loaded")
  const mainLoading = useAttributeValue("loading")
  const mainError = useAttributeValue("error")
  const visibleDimensionIds = useVisibleDimensionIds()
  const comparable = getSharedUnit(getComparedUnits(chart, visibleDimensionIds)) !== null

  const forceUpdate = useForceUpdate()
  useImmediateListener(
    () => chart.onAttributesChange(compareRequestAttributes, forceUpdate),
    [chart]
  )

  const current = storedKey === getCompareRequestKey(chart)
  const rawPeriods = current ? storedPeriods : null
  const loading = compareLoading || (!!storedPeriods?.length && !current && !error)

  const { periods, dimensionId, mixedUnits } = useMemo(() => {
    if (!rawPeriods?.length) return { periods: [], dimensionId: undefined, mixedUnits: false }

    const visibleIds = chart.getDimensionIds().length ? visibleDimensionIds : null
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
  }, [rawPeriods, tab, overlays?.highlight?.range, visibleDimensionIds, comparable])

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
