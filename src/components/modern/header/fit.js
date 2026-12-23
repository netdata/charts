import { useEffect, useLayoutEffect, useReducer, useRef, useState } from "react"

export const maxLevel = 6
export const minTitleWidth = 120
const tolerance = 1

export const getDetail = level => ({
  zoom: level < 1,
  askLabel: level < 2,
  pill: level >= 5 ? "rate" : level >= 3 ? "short" : "full",
  attention: level >= 6 ? "dot" : level >= 4 ? "label" : "full",
})

export const getNextLevel = ({
  level,
  rowWidth,
  leftWidth,
  rightWidth,
  gap,
  titleShown,
  titleNatural,
  widths,
}) => {
  if (!rowWidth) return level

  const needed = Math.min(titleNatural, minTitleWidth)
  const room = titleShown + rowWidth - leftWidth - gap - rightWidth

  if (room < needed - tolerance) return Math.min(level + 1, maxLevel)

  const fuller = widths[level - 1]
  if (level > 0 && fuller !== undefined && room - (fuller - rightWidth) >= needed) return level - 1

  return level
}

const measureHeader = (row, left, right) => {
  const title = left.querySelector("h3")

  return {
    rowWidth: row.clientWidth,
    leftWidth: left.offsetWidth,
    rightWidth: right.offsetWidth,
    gap: parseFloat(getComputedStyle(row).columnGap) || 0,
    titleShown: title ? title.clientWidth : 0,
    titleNatural: title ? title.scrollWidth : 0,
  }
}

export const useHeaderFit = () => {
  const rowRef = useRef(null)
  const leftRef = useRef(null)
  const rightRef = useRef(null)
  const widthsRef = useRef({})
  const observedRef = useRef(false)
  const [level, setLevel] = useState(0)
  const [, remeasure] = useReducer(count => count + 1, 0)

  useLayoutEffect(() => {
    const row = rowRef.current
    const left = leftRef.current
    const right = rightRef.current
    if (!observedRef.current || !row || !left || !right) return

    const measured = measureHeader(row, left, right)
    widthsRef.current[level] = measured.rightWidth
    const next = getNextLevel({ level, ...measured, widths: widthsRef.current })
    if (next !== level) setLevel(next)
  })

  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(() => {
      observedRef.current = true
      remeasure()
    })
    ;[rowRef, leftRef, rightRef].forEach(ref => ref.current && observer.observe(ref.current))
    return () => observer.disconnect()
  }, [])

  return { level, rowRef, leftRef, rightRef }
}
