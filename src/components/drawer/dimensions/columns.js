import { Flex, TextSmall } from "@netdata/netdata-ui"
import Color, { ColorBar } from "@/components/line/dimensions/color"
import Name from "@/components/line/dimensions/name"
import { useAttributeValue, useVisibleDimensionId, convert } from "@/components/provider"
import Label from "@/components/filterToolbox/label"
import { rowFlavours } from "@/components/line/popover/dimensions"
import { ValueUnitHeader } from "@/components/line/dimensions/valueWithUnit"
import {
  CachedValue,
  getCachedValue,
  makeNumberSortingFn,
  makeStatColumns,
  valueColumnMinSize,
  valueColumnSize,
} from "./statColumns"

export { makeNumberSortingFn }

const rowValueKeys = {
  ANOMALY_RATE: "arp",
  default: "value",
}

const metricsByValue = {
  dimension: "dimensions",
  node: "nodes",
  instance: "instances",
  label: "labels",
  value: "values",
  default: "values",
}

const emptyArray = []

const LabelCell = ({
  fallbackExpandKey,
  row: { original: id, depth = 0, getCanExpand, getToggleExpandedHandler, getIsExpanded },
}) => {
  const [, row] = useAttributeValue("hoverX") || emptyArray
  const rowFlavour = rowFlavours[row] || rowFlavours.default

  const visible = useVisibleDimensionId(id)

  return (
    <Flex
      justifyContent="between"
      alignItems="center"
      padding={[0, 0, 0, depth * 3]}
      opacity={visible ? null : "weak"}
      width="100%"
    >
      <Flex alignItems="center" gap={1} position="relative" width="100%">
        {visible && (
          <ColorBar
            id={id}
            valueKey={rowValueKeys[rowFlavour] || rowValueKeys.default}
            position="absolute"
            top={1}
            left={0}
            backgroundOpacity={0.4}
            round
            height={4}
          >
            <Color id={id} />
          </ColorBar>
        )}
        <Name padding={[1, 2]} flex id={id} />
      </Flex>
      {getCanExpand() && (
        <Label
          label={
            metricsByValue[row.original.value] ||
            metricsByValue[fallbackExpandKey] ||
            metricsByValue.default
          }
          onClick={e => {
            getToggleExpandedHandler()(e)
            setTimeout(() => e.target.scrollIntoView({ behavior: "smooth", block: "nearest" }))
          }}
          iconRotate={getIsExpanded() ? 2 : null}
          textProps={{ color: "textLite" }}
        />
      )}
    </Flex>
  )
}

export const labelColumn = (chart, fallbackExpandKey) => ({
  id: "label",
  header: <TextSmall strong>Name</TextSmall>,
  accessorFn: id => chart.getDimensionName(id),
  size: 200,
  minSize: 60,
  renderString: row => chart.getDimensionName(row.original),
  cell: props => <LabelCell {...props} fallbackExpandKey={fallbackExpandKey} />,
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
  { key = "value", period = "latest", objKey, unitsKey = "units", valueCache, fractionDigits, unit }
) => {
  const dimensionId = row.original
  if (!chart.isDimensionVisible(dimensionId)) return ""

  const value = getCachedValue(chart, valueCache, dimensionId, { key, period, objKey })
  const unitAttributes =
    unit === undefined && value !== null && value !== "-"
      ? chart.getUnitAttributesForValue(value, { dimensionId, key: unitsKey })
      : undefined
  const convertedValue = convert(chart, value, {
    valueKey: key,
    fractionDigits,
    dimensionId,
    unitsKey,
    unitAttributes,
  })
  const convertedUnit =
    unit === undefined ? chart.getUnitSign({ dimensionId, key: unitsKey, unitAttributes }) : unit

  return convertedUnit ? `${convertedValue} ${convertedUnit}` : convertedValue
}

export const valueColumn = (chart, { valueCache } = {}) => ({
  id: "value",
  header: <ValueUnitHeader label="Value" strong={false} />,
  headerString: () => "Value",
  size: valueColumnSize,
  minSize: valueColumnMinSize,
  renderString: row =>
    renderValueString(chart, row, {
      valueCache,
    }),
  cell: ({ row: { original: id } }) => (
    <CachedValue period="latest" id={id} valueCache={valueCache} />
  ),
  sortingFn: makeNumberSortingFn(chart, { key: "value", period: "latest", valueCache }),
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
