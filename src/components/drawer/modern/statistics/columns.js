import { Flex, TextSmall } from "@netdata/netdata-ui"
import { SquareSwatch } from "@/components/modern/swatch"
import Name from "@/components/line/dimensions/name"
import { LegendRowAction } from "@/components/modern/rowAction"
import { useChart, useVisibleDimensionId } from "@/components/provider"
import { valueString } from "../../valueFormat"
import { getCurrentValuePoint, useValuePoint, useValueHeaderLabel } from "./point"
import { ValueUnitHeader } from "@/components/line/dimensions/valueWithUnit"
import {
  CachedValue,
  getCachedValue,
  makeNumberSortingFn,
  makeStatColumns,
  valueColumnMinSize,
  valueColumnSize,
} from "../../dimensions/statColumns"

const NameCell = ({ id }) => {
  const chart = useChart()
  const visible = useVisibleDimensionId(id)

  return (
    <Flex alignItems="center" gap={2} width="100%" opacity={visible ? null : "weak"}>
      <SquareSwatch
        swatchColor={chart.selectDimensionColor(id)}
        data-testid="drawer-statistics-swatch"
      />
      <Name padding={[1, 0]} flex id={id} />
      <LegendRowAction row={{ id, name: chart.getDimensionName(id) }} />
    </Flex>
  )
}

export const labelColumn = chart => ({
  id: "label",
  header: <TextSmall strong>Name</TextSmall>,
  headerString: () => "Name",
  accessorFn: id => chart.getDimensionName(id),
  size: 200,
  minSize: 60,
  renderString: row => chart.getDimensionName(row.original),
  cell: ({ row: { original: id } }) => <NameCell id={id} />,
  sortingFn: (rowA, rowB) => {
    const aName = chart.getDimensionName(rowA.original)
    const bName = chart.getDimensionName(rowB.original)

    return aName.localeCompare(bName, undefined, {
      sensitivity: "accent",
      ignorePunctuation: true,
    })
  },
})

const renderValueString = (
  chart,
  row,
  {
    key = "value",
    period = "latest",
    objKey,
    unitsKey = "units",
    valueCache,
    pointIndex,
    fractionDigits,
    unit,
  }
) => {
  const dimensionId = row.original
  if (!chart.isDimensionVisible(dimensionId)) return ""

  const value = getCachedValue(chart, valueCache, dimensionId, {
    key,
    period,
    objKey,
    pointIndex,
  })

  return valueString(chart, value, { dimensionId, valueKey: key, unitsKey, fractionDigits, unit })
}

const ValueHeader = () => <ValueUnitHeader label={useValueHeaderLabel()} strong={false} />

const PointValue = ({ id, valueCache }) => {
  const { index } = useValuePoint()

  return <CachedValue period="latest" id={id} valueCache={valueCache} pointIndex={index} />
}

export const valueColumn = (chart, { valueCache } = {}) => ({
  id: "value",
  header: <ValueHeader />,
  headerString: () => "Value",
  size: valueColumnSize,
  minSize: valueColumnMinSize,
  renderString: row =>
    renderValueString(chart, row, {
      valueCache,
      pointIndex: getCurrentValuePoint(chart).index,
    }),
  cell: ({ row: { original: id } }) => <PointValue id={id} valueCache={valueCache} />,
  sortingFn: (rowA, rowB) =>
    makeNumberSortingFn(chart, {
      key: "value",
      period: "latest",
      valueCache,
      pointIndex: getCurrentValuePoint(chart).index,
    })(rowA, rowB),
})

export const {
  anomalyColumn,
  minColumn,
  avgColumn,
  maxColumn,
  medianColumn,
  stdDevColumn,
  p95Column,
  rangeColumn,
  volumeColumn,
} = makeStatColumns(renderValueString)
