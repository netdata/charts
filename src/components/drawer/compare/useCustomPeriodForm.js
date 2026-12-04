import { useState } from "react"
import { useAttributeValue } from "@/components/provider"

const secondsInHour = 60 * 60
const secondsInDay = 24 * secondsInHour

export const normalizeInitialValues = initialValues => {
  const { label = "", offsetSeconds = 0 } = initialValues || {}

  const days = Math.floor(offsetSeconds / secondsInDay)
  const hours = Math.floor((offsetSeconds % secondsInDay) / secondsInHour)
  return { label, days: days ? days.toString() : "", hours: hours ? hours.toString() : "" }
}

export const generateLabel = (days, hours, locale) => {
  const rtf = new Intl.RelativeTimeFormat(locale || "en", { numeric: "always" })

  if (days > 0 && hours === 0) {
    return rtf.format(-days, "day")
  }
  if (hours > 0 && days === 0) {
    return rtf.format(-hours, "hour")
  }
  if (days > 0 && hours > 0) {
    return `${rtf.format(-days, "day")} and ${rtf.format(-hours, "hour")}`
  }
  return ""
}

export const getOffsetSeconds = (offsetDays, offsetHours) => {
  const days = parseInt(offsetDays) || 0
  const hours = parseInt(offsetHours) || 0

  return { days, hours, offsetSeconds: days * secondsInDay + hours * secondsInHour }
}

export const makeCustomPeriod = ({ initialValues, label, offsetDays, offsetHours, locale }) => {
  const { days, hours, offsetSeconds } = getOffsetSeconds(offsetDays, offsetHours)
  if (offsetSeconds <= 0) return null

  const finalLabel = label.trim() || generateLabel(days, hours, locale)
  if (!finalLabel) return null

  return {
    id: initialValues?.id || `custom_${Date.now()}`,
    label: finalLabel,
    offsetSeconds,
  }
}

const useCustomPeriodForm = ({ onSubmit, initialValues }) => {
  const normalizedValues = normalizeInitialValues(initialValues)
  const locale = useAttributeValue("locale")

  const [label, setLabel] = useState(normalizedValues.label)
  const [offsetDays, setOffsetDays] = useState(normalizedValues.days)
  const [offsetHours, setOffsetHours] = useState(normalizedValues.hours)

  const hasOffset = getOffsetSeconds(offsetDays, offsetHours).offsetSeconds > 0

  const handleAdd = () => {
    const customPeriod = makeCustomPeriod({
      initialValues,
      label,
      offsetDays,
      offsetHours,
      locale,
    })

    if (customPeriod) onSubmit(customPeriod)
  }

  return {
    label,
    setLabel,
    offsetDays,
    setOffsetDays,
    offsetHours,
    setOffsetHours,
    hasOffset,
    handleAdd,
  }
}

export default useCustomPeriodForm
