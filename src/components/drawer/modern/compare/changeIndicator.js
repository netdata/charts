import { DeltaPill } from "@/components/modern/table/columns"
import { useChart } from "@/components/provider"
import useStatReading from "../../compare/useStatReading"
import { formatChange } from "../../format"
import Explain from "../explain"

const useReading = (value, valueKey, dimensionId) => {
  const { convertedValue, displayUnit } = useStatReading(value, valueKey, { dimensionId })

  return `${convertedValue}${displayUnit ? ` ${displayUnit}` : ""}`
}

const ChangeIndicator = ({ change, valueKey, dimensionId }) => {
  const chart = useChart()
  const now = useReading(change?.now, valueKey, dimensionId)
  const then = useReading(change?.then, valueKey, dimensionId)

  if (!change) return null

  const content =
    change.percent === null
      ? `Nothing to compare with: it was ${then} then, against ${now} now.`
      : `Now ${now} vs ${then} then.`

  return (
    <Explain content={content}>
      <DeltaPill data-testid="comparison-change">{formatChange(chart, change.percent)}</DeltaPill>
    </Explain>
  )
}

export default ChangeIndicator
