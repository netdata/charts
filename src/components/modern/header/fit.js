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
  leftOverflow,
  rightWidth,
  gap,
  titleShown,
  titleNatural,
  widths,
}) => {
  if (!rowWidth) return level

  const needed = Math.min(titleNatural, minTitleWidth)
  const room = titleShown + rowWidth - leftWidth - gap - rightWidth - leftOverflow

  if (room < needed - tolerance) return Math.min(level + 1, maxLevel)

  const fuller = widths[level - 1]
  if (level > 0 && fuller !== undefined && room - (fuller - rightWidth) >= needed) return level - 1

  return level
}

const overflowOf = element => (element ? Math.max(0, element.scrollWidth - element.clientWidth) : 0)

const measureHeader = (row, left, right) => {
  const title = left.querySelector("h3")

  return {
    rowWidth: row.clientWidth,
    leftWidth: left.offsetWidth,
    leftOverflow: overflowOf(left) + overflowOf(left.firstElementChild),
    rightWidth: right.offsetWidth,
    gap: parseFloat(getComputedStyle(row).columnGap) || 0,
    titleShown: title ? title.clientWidth : 0,
    titleNatural: title ? title.scrollWidth : 0,
  }
}

const isSameContent = (previous, next) =>
  previous.length === next.length && previous.every((value, index) => value === next[index])

export const useHeaderFit = content => {
  const [row, setRow] = useState(null)
  const [left, setLeft] = useState(null)
  const [right, setRight] = useState(null)
  const widthsRef = useRef({})
  const contentRef = useRef(content)
  const observedRef = useRef(false)
  const [level, setLevel] = useState(0)
  const [, remeasure] = useReducer(count => count + 1, 0)

  useLayoutEffect(() => {
    if (!observedRef.current || !row || !left || !right) return

    const measured = measureHeader(row, left, right)
    const known = widthsRef.current[level]
    const changed =
      !isSameContent(contentRef.current, content) ||
      (known !== undefined && known !== measured.rightWidth)
    contentRef.current = content

    if (changed) {
      widthsRef.current = {}
      if (level > 0) {
        setLevel(0)
        return
      }
    }

    widthsRef.current[level] = measured.rightWidth
    const next = getNextLevel({ level, ...measured, widths: widthsRef.current })
    if (next !== level) setLevel(next)
  })

  useEffect(() => {
    if (typeof ResizeObserver === "undefined" || !row || !left || !right) return
    const observer = new ResizeObserver(() => {
      observedRef.current = true
      remeasure()
    })
    ;[row, left, right].forEach(element => observer.observe(element))
    return () => observer.disconnect()
  }, [row, left, right])

  return { level, rowRef: setRow, leftRef: setLeft, rightRef: setRight }
}
