import { useMemo } from "react"
import { useChart, useAttributeValue, useVisibleDimensionIds } from "@/components/provider"
import { hasVolume, getDimensionsUnits } from "@/helpers/statistics"

export default () => {
  const chart = useChart()
  const showAdvancedStats = useAttributeValue("drawer.showAdvancedStats", false)
  const viewDimensions = useAttributeValue("viewDimensions")
  const visibleDimensionIds = useVisibleDimensionIds()

  return useMemo(
    () => showAdvancedStats && hasVolume(getDimensionsUnits(chart, visibleDimensionIds)),
    [chart, showAdvancedStats, viewDimensions, visibleDimensionIds]
  )
}
