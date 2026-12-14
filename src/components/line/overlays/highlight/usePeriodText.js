import { useFormatDate, useFormatTime } from "@/components/provider"

const usePeriodText = ([after, before]) => {
  const startTime = useFormatTime(after * 1000)
  const endTime = useFormatTime(before * 1000)
  const startDate = useFormatDate(after * 1000)
  const endDate = useFormatDate(before * 1000)

  if (startDate === endDate) return `${startTime}–${endTime}`

  return `${startDate} ${startTime}–${endDate} ${endTime}`
}

export default usePeriodText
