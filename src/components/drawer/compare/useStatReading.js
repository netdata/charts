import { stripRateUnit } from "@/helpers/units"
import { useValueWithUnit } from "@/components/provider"

export const getStatUnit = (unit, valueKey) => (valueKey === "volume" ? stripRateUnit(unit) : unit)

export default (value, valueKey, options = {}) => {
  const { convertedValue, convertedUnit } = useValueWithUnit(value, {
    ...options,
    valueKey,
    scaleByValue: true,
  })

  return {
    convertedValue,
    displayUnit: getStatUnit(convertedUnit, valueKey),
  }
}
