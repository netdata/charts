import { isStateUnits } from "@/helpers/units"

const averageUnits = new Set([
  "%",
  "percentage",
  "percent",
  "rotations/min",
  "ratio",
  "seconds",
  "seconds ago",
  "milliseconds",
  "millisec",
  "c[CPU]",
  "{rotation}/min",
  "1",
  "s",
  "ms",
  "log2 s",
  "minutes",
  "hours",
  "interval",
  "ticks",
  "celsius",
  "c",
  "mhz",
  "hz",
  "volts",
  "kwh",
  "ampere",
  "amps",
  "dbm",
  "value",
  "stratum",
  "units",
  "watt",
  "temperature",
  "random number",
  "rpm",
  "quadro",
  "adv/item",
  "multiplier",
  "geforce",
  "min",
  "h",
  "{tick}",
  "Cel",
  "Hz",
  "MHz",
  "V",
  "A",
  "W",
  "dB[mW]",
  "{stratum}",
  "[degF]",
])

const averageRegex = /(%|\/operation|\/run| run|\/request)/

export default chart => {
  let unit = chart.getUnits()
  if (Array.isArray(unit)) unit = unit.filter(Boolean)

  unit = (Array.isArray(unit) ? unit.length : unit) ? unit : chart.getAttribute("contextUnit")

  if (!unit) return "avg"

  const isAverage = [].concat(unit).some(
    value => averageUnits.has(value) || averageRegex.test(value.toLowerCase())
  )
  if (isAverage) return "avg"

  if (isStateUnits(unit)) return "sum"

  return "avg"
}
