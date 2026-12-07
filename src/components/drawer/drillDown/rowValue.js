import { Flex } from "@netdata/netdata-ui"
import ValueWithUnit, { ValueUnitGrid } from "@/components/line/dimensions/valueWithUnit"
import { useChart } from "@/components/provider"
import { formatUnknownUnitValue, hasUnit, unknownUnitExplanation } from "./units"

const RowValue = ({ value, row, color, Hint }) => {
  const chart = useChart()

  if (hasUnit(row))
    return <ValueWithUnit value={value} dimensionId={row.unitDimensionId} color={color} />

  const grid = <ValueUnitGrid value={formatUnknownUnitValue(chart, value)} color={color} />

  return value == null ? (
    grid
  ) : (
    <Hint content={unknownUnitExplanation}>
      <Flex width="100%">{grid}</Flex>
    </Hint>
  )
}

export default RowValue
