import { convert } from "@/components/provider"
import { getConversionAttributes } from "@/helpers/unitConversion/getConversionUnits"

export const valueString = (
  chart,
  value,
  { dimensionId, valueKey, unitsKey = "units", fractionDigits, unit } = {}
) => {
  if (value === null || value === undefined || value === "-") return "-"

  const unitAttributes =
    unit === undefined
      ? chart.getUnitAttributesForValue(value, { dimensionId, key: unitsKey })
      : undefined
  const converted = convert(chart, value, {
    valueKey,
    fractionDigits,
    dimensionId,
    unitsKey,
    unitAttributes,
  })
  const convertedUnit =
    unit === undefined ? chart.getUnitSign({ dimensionId, key: unitsKey, unitAttributes }) : unit

  return converted === "-" || !convertedUnit ? converted : `${converted} ${convertedUnit}`
}

export const convertLatest = (chart, series) => {
  if (!series || series.latest === null) return { value: "-", unit: "" }

  const unitAttributes = getConversionAttributes(chart, series.unit, {
    min: series.latest,
    max: series.latest,
  })

  return {
    value: chart.getConvertedValue(series.latest, { unitAttributes }),
    unit: chart.getUnitSign({ unitAttributes }),
  }
}

export const formatLatest = (chart, series) => {
  const { value, unit } = convertLatest(chart, series)

  return unit ? `${value} ${unit}` : value
}
