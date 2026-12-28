import getConversionUnits, { getConversionAttributes } from "./getConversionUnits"

const getDimensionStats = (chart, result, dimensionId) => {
  const byDimension = result?.byDimension
  if (!byDimension) return null

  const dimensionName = chart.getRawDimensionName(dimensionId)

  return byDimension[dimensionId] || byDimension[dimensionName] || null
}

const getDimensionUnit = (chart, unitsKey, dimensionId) =>
  unitsKey === "units" ? chart.getDimensionUnit(dimensionId) : chart.getAttribute(unitsKey)?.[0]

const getUnitsByDimension = (chart, unitsKey, result, min, max) =>
  (chart.getDimensionIds?.() || []).reduce((h, dimensionId) => {
    const dimSts = getDimensionStats(chart, result, dimensionId)
    const unit = getDimensionUnit(chart, unitsKey, dimensionId)

    if (!dimSts || !unit) return h

    h[dimensionId] = getConversionAttributes(chart, unit, {
      min: dimSts.min ?? min,
      max: dimSts.max ?? max,
    })

    return h
  }, Object.create(null))

const baseConvert = (chart, unitsKey = "units", min, max) => {
  const result = chart.getPayload()
  const {
    method,
    fractionDigits,
    prefix = "",
    base = "",
    divider,
    labelMode,
  } = getConversionUnits(chart, unitsKey, { min, max })

  const unitsStsByContext = chart.getAttribute(`${unitsKey}StsByContext`)

  chart.updateAttribute(
    `${unitsKey}ByContext`,
    Object.keys(unitsStsByContext).reduce((h, ctx) => {
      h[ctx] = getConversionAttributes(chart, unitsStsByContext[ctx].units, {
        min: unitsStsByContext[ctx]?.min ?? min,
        max: unitsStsByContext[ctx]?.max ?? max,
      })
      return h
    }, {})
  )

  chart.updateAttributes({
    [`${unitsKey}ByDimension`]: getUnitsByDimension(chart, unitsKey, result, min, max),
    [`${unitsKey}ConversionMethod`]: method,
    [`${unitsKey}ConversionPrefix`]: prefix,
    [`${unitsKey}ConversionBase`]: base,
    [`${unitsKey}ConversionLabelMode`]: labelMode,
    [`${unitsKey}ConversionFractionDigits`]: fractionDigits,
    [`${unitsKey}ConversionDivider`]: divider,
  })
}

export default chart => {
  const convert = (min, max) => {
    baseConvert(chart, "units", min, max)
    baseConvert(chart, "dbUnits", min, max)

    chart.updateAttributes({
      min,
      max,
    })
  }

  const onConvert = (ymin, ymax) => {
    const staticValueRange = chart.getAttribute("staticValueRange")

    if (Array.isArray(staticValueRange) && staticValueRange.every(bound => bound !== null)) {
      convert(...staticValueRange)
      return
    }

    const result = chart.getPayload()

    const dimMinMax = result?.byDimension
      ? chart.getVisibleDimensionIds().reduce(
          (h, d) => {
            const dimSts = getDimensionStats(chart, result, d)

            if (dimSts && dimSts.min <= h.min) h.min = dimSts.min
            if (dimSts && dimSts.max >= h.max) h.max = dimSts.max
            return h
          },
          { min: Infinity, max: -Infinity }
        )
      : { min: Infinity, max: -Infinity }

    const [staticMin, staticMax] = Array.isArray(staticValueRange) ? staticValueRange : []

    if (dimMinMax.min === Infinity) {
      if (typeof ymin === "undefined" || typeof ymax === "undefined") return

      convert(staticMin ?? ymin, staticMax ?? ymax)

      return
    }

    convert(staticMin ?? dimMinMax.min, staticMax ?? dimMinMax.max)
  }

  const offVisibleDimensionsChanged = chart.on("visibleDimensionsChanged", () => onConvert())
  const offYAxisChange = chart.on("yAxisChange", onConvert)
  // unit preferences feed the conversable checks, so they must re-run conversion themselves
  const offTemperature = chart.onAttributeChange("temperature", () => onConvert())
  const offSecondsAsTime = chart.onAttributeChange("secondsAsTime", () => onConvert())

  return () => {
    offYAxisChange()
    offVisibleDimensionsChanged()
    offTemperature()
    offSecondsAsTime()
  }
}
