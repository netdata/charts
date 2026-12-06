import { getConversionAttributes } from "@/helpers/unitConversion/getConversionUnits"
import { valueString } from "../valueFormat"

export const unknownUnitExplanation = "Unit unknown: this row matches series with different units."

const unknown = { unit: null, unitDimensionId: null }

const toUnit = (unit, unitDimensionId) => ({ unit, unitDimensionId })

const getSharedUnit = entries => {
  const [first] = entries
  if (!first || first.unit == null) return unknown

  return entries.every(entry => entry.unit === first.unit) ? first : unknown
}

const getSeriesFields = (id, index, grouped, contexts) => {
  const parts = id.split(",")
  const fields =
    parts.length === grouped.length
      ? Object.fromEntries(grouped.map((field, position) => [field, parts[position]]))
      : {}

  return contexts[index] === undefined ? fields : { ...fields, context: contexts[index] }
}

const toKey = (fields, keys) => JSON.stringify(keys.map(key => fields[key] ?? null))

export const makeUnitResolver = (view, groupBy = []) => {
  const { ids = [], units = [], contexts = [], grouped = [] } = view || {}
  if (!ids.length) return () => unknown

  if (units.every(unit => unit === units[0])) {
    const shared = toUnit(units[0], ids[0])
    return () => shared
  }

  const keys = [...grouped, "context"].filter(field => groupBy.includes(field))
  if (!keys.length) return () => unknown

  const seriesByKey = new Map()
  const unmatchable = []

  ids.forEach((id, index) => {
    const fields = getSeriesFields(id, index, grouped, contexts)
    const series = toUnit(units[index], id)

    if (keys.some(key => fields[key] === undefined)) return unmatchable.push(series)

    const key = toKey(fields, keys)
    if (!seriesByKey.has(key)) seriesByKey.set(key, [])
    seriesByKey.get(key).push(series)
  })

  const unitByKey = new Map(
    [...seriesByKey].map(([key, series]) => [key, getSharedUnit([...series, ...unmatchable])])
  )

  return (groupedBy = {}) => unitByKey.get(toKey(groupedBy, keys)) || unknown
}

export const getRowsUnit = rows =>
  getSharedUnit(rows.map(row => toUnit(row.unit, row.unitDimensionId)))

export const hasUnit = row => row.unit != null

export const rowsShareUnit = rows => hasUnit(getRowsUnit(rows))

const unknownUnitAttributes = (chart, value) =>
  getConversionAttributes(chart, "", { min: value, max: value })

export const formatUnknownUnitValue = (chart, value) =>
  value == null
    ? "-"
    : chart.getConvertedValue(value, { unitAttributes: unknownUnitAttributes(chart, value) })

export const rowValueString = (chart, value, row) => {
  if (hasUnit(row)) return valueString(chart, value, { dimensionId: row.unitDimensionId })

  return formatUnknownUnitValue(chart, value)
}
