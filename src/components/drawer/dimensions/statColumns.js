import { useChart, useVisibleDimensionId, getValueByPeriod } from "@/components/provider"
import { ValueUnitGrid, ValueUnitHeader } from "@/components/line/dimensions/valueWithUnit"
import useStatReading, { getStatUnit } from "../compare/useStatReading"
import { formatAnomalyRate } from "../format"
import { isRateUnit } from "@/helpers/units"

export const valueColumnSize = 144
export const valueColumnMinSize = 120

export const getCachedValue = (
  chart,
  valueCache,
  id,
  { key, period, objKey, allowNull = true, pointIndex }
) => {
  if (pointIndex !== undefined)
    return pointIndex === -1
      ? null
      : chart.getDimensionValue(id, pointIndex, {
          valueKey: key,
          abs: chart.getAttribute("abs"),
          allowNull,
        })

  if (!objKey && valueCache) return valueCache.get(id, key, { period })

  return (getValueByPeriod[period] || getValueByPeriod.latest)({
    chart,
    id,
    valueKey: key,
    objKey,
    allowNull,
  })
}

const appliesToAll = () => true

export const makeNumberSortingFn =
  (chart, { key, period, objKey, valueCache, pointIndex, appliesTo = appliesToAll }) =>
  (rowA, rowB) => {
    const aId = rowA.original
    const bId = rowB.original

    const valueOf = id =>
      appliesTo(chart, id)
        ? getCachedValue(chart, valueCache, id, { key, period, objKey, pointIndex })
        : null
    const aValue = valueOf(aId)
    const bValue = valueOf(bId)

    const aMissing = !isFinite(aValue) || aValue === null
    const bMissing = !isFinite(bValue) || bValue === null

    if (aMissing !== bMissing) return aMissing ? 1 : -1

    const result = aMissing ? 0 : aValue - bValue

    if (!result || isNaN(result))
      return aId.localeCompare(bId, undefined, {
        sensitivity: "accent",
        ignorePunctuation: true,
      })

    return result > 0 ? 1 : -1
  }

export const CachedValue = ({
  id,
  valueKey = "value",
  period = "latest",
  objKey,
  unitsKey,
  valueCache,
  pointIndex,
  fractionDigits,
  unit,
  color,
  strong,
}) => {
  const chart = useChart()
  const visible = useVisibleDimensionId(id)
  const value = getCachedValue(chart, valueCache, id, {
    key: valueKey,
    period,
    objKey,
    pointIndex,
  })
  const { convertedValue, displayUnit } = useStatReading(value, valueKey, {
    dimensionId: id,
    unitsKey,
    fractionDigits,
  })

  if (!visible) return null

  return (
    <ValueUnitGrid
      value={convertedValue}
      unit={unit === undefined ? displayUnit : unit}
      color={color}
      strong={strong}
    />
  )
}

const formatOrDash = (chart, value, format) =>
  value === null || value === undefined ? "-" : format(chart, value)

const FormattedValue = ({ id, valueKey, period, objKey, valueCache, format, unit, color }) => {
  const chart = useChart()
  const visible = useVisibleDimensionId(id)
  const value = getCachedValue(chart, valueCache, id, { key: valueKey, period, objKey })

  if (!visible) return null

  return <ValueUnitGrid value={formatOrDash(chart, value, format)} unit={unit} color={color} />
}

const formattedString = (chart, row, { key, period, objKey, valueCache, format, unit }) => {
  const id = row.original
  if (!chart.isDimensionVisible(id)) return ""

  const value = getCachedValue(chart, valueCache, id, { key, period, objKey })

  const text = formatOrDash(chart, value, format)

  return text === "-" ? text : `${text} ${unit}`
}

const statDefinitions = {
  anomaly: {
    key: "arp",
    label: "Anomaly",
    format: formatAnomalyRate,
    unit: "%",
    color: "anomalyTextFocus",
  },
  min: { key: "min", label: "Min" },
  avg: { key: "avg", label: "Avg" },
  max: { key: "max", label: "Max" },
  median: { key: "median", label: "Median" },
  stdDev: { key: "stddev", label: "StdDev" },
  p95: { key: "p95", label: "P95", headerString: "95th Percentile" },
  range: { key: "range", label: "Range" },
  volume: {
    key: "volume",
    label: "Volume",
    appliesTo: (chart, id) => isRateUnit(chart.getDimensionUnit(id)),
  },
}

const makeStatColumn =
  (name, renderValueString) =>
  (chart, { period, objKey, valueCache }) => {
    const {
      key,
      label,
      headerString = label,
      format,
      unit,
      color,
      appliesTo = appliesToAll,
    } = statDefinitions[name]
    const options = { key, period, objKey, valueCache, format, unit }
    const renderString = row =>
      format
        ? formattedString(chart, row, options)
        : getStatUnit(renderValueString(chart, row, options), key)

    return {
      id: objKey ? `${objKey}-${key}` : key,
      header: <ValueUnitHeader label={label} strong={false} />,
      headerString: () => headerString,
      size: valueColumnSize,
      minSize: valueColumnMinSize,
      renderString: row => (appliesTo(chart, row.original) ? renderString(row) : ""),
      cell: ({ row: { original: id } }) =>
        appliesTo(chart, id) &&
        (format ? (
          <FormattedValue
            id={id}
            valueKey={key}
            period={period}
            objKey={objKey}
            valueCache={valueCache}
            format={format}
            unit={unit}
            color={color}
          />
        ) : (
          <CachedValue
            period={period}
            objKey={objKey}
            id={id}
            valueKey={key}
            valueCache={valueCache}
            unit={unit}
            color={color}
          />
        )),
      sortingFn: makeNumberSortingFn(chart, { key, period, objKey, valueCache, appliesTo }),
    }
  }

export const makeStatColumns = renderValueString => ({
  anomalyColumn: makeStatColumn("anomaly", renderValueString),
  minColumn: makeStatColumn("min", renderValueString),
  avgColumn: makeStatColumn("avg", renderValueString),
  maxColumn: makeStatColumn("max", renderValueString),
  medianColumn: makeStatColumn("median", renderValueString),
  stdDevColumn: makeStatColumn("stdDev", renderValueString),
  p95Column: makeStatColumn("p95", renderValueString),
  rangeColumn: makeStatColumn("range", renderValueString),
  volumeColumn: makeStatColumn("volume", renderValueString),
})
