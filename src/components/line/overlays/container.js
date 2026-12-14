import { useRef, useState, useLayoutEffect, memo } from "react"
import styled from "styled-components"
import { Flex } from "@netdata/netdata-ui"
import { useChart, useChartUI } from "@/components/provider"

export const alignment = {
  chartMiddle: "chartMiddle",
  elementMiddle: "elementMiddle",
  elementRight: "elementRight",
  elementLeft: "elementLeft",
  elementFull: "elementFull",
  elementSide: "elementSide",
}

const sideGap = 8

export const getSideRight = ({ from, chartWidth, elementWidth, gap = sideGap }) => {
  const right = from + gap + elementWidth
  if (right <= chartWidth) return right
  if (from - gap - elementWidth >= 0) return from - gap

  return Math.min(Math.max(right, elementWidth), chartWidth)
}

export const getInsideRight = ({ right, chartWidth, elementWidth }) =>
  Math.min(Math.max(right, elementWidth), chartWidth)

const calcByAlignment = {
  [alignment.chartMiddle]: ({ from, chartWidth, element }) => [
    60,
    Math.min(from - 24, 60 + chartWidth / 2 + element.firstChild?.offsetWidth / 2),
  ],
  [alignment.chartLeft]: ({ chartWidth, element }) => [
    0,
    element.firstChild?.offsetWidth - chartWidth,
  ],
  [alignment.elementMiddle]: ({ from, width, element }) => [
    from,
    from + width / 2 + element.firstChild?.offsetWidth / 2,
  ],
  [alignment.elementRight]: ({ from, width }) => [from, from + width],
  [alignment.elementLeft]: ({ from }) => [from, from],
  [alignment.elementSide]: ({ from, chartWidth, element }) => [
    from,
    getSideRight({ from, chartWidth, elementWidth: element.firstChild?.offsetWidth || 0 }),
  ],
}

const HorizontalContainer = styled(Flex)`
  position: absolute;
  ${({ noTransform }) => (noTransform ? "" : "transform: translateY(-50%)")};
  ${({ top }) => top && `top: ${top};`};
  ${({ bottom }) => bottom && `bottom: ${bottom};`};
  ${({ left }) => left && `left: ${left};`};
  ${({ right }) => right && `right: ${right};`};
  ${({ noEvents }) => noEvents && `pointer-events: none;`};

  overflow: hidden;
`

const getHorizontalPosition = (align = alignment.elementMiddle, chart, area, element, uiName) => {
  const { from, width } = area

  const chartWidth = chart.getUI(uiName).getChartWidth()
  const calcAlignment = calcByAlignment[align] || calcByAlignment.elementMiddle

  return calcAlignment({ from, width, chartWidth, element })
}

const Container = ({ id, align, right = 0, inside, fixed, children, uiName, ...rest }) => {
  const ref = useRef()
  const areaRef = useRef()
  const [area, setArea] = useState()
  const chart = useChart()
  const ui = useChartUI(uiName)

  const updateRight = area => {
    if (!chart || !chart.getUI(uiName) || !area || !ref.current) return

    const [, calculatedRight] = getHorizontalPosition(align, chart, area, ref.current, uiName)

    const position = inside
      ? getInsideRight({
          right: calculatedRight + right,
          chartWidth: chart.getUI(uiName).getChartWidth(),
          elementWidth: ref.current.firstChild?.offsetWidth || 0,
        })
      : calculatedRight + right

    ref.current.style.right = `calc(100% - ${position}px)`
  }

  useLayoutEffect(
    () =>
      !fixed &&
      ui.on(`overlayedAreaChanged:${id}`, area => {
        areaRef.current = area
        updateRight(area)
        setArea(s => (!!s !== !!area ? area : s))
      }),
    [chart, ui, uiName, id, fixed, align, right, inside]
  )

  useLayoutEffect(() => !fixed && updateRight(area), [area])

  useLayoutEffect(() => {
    const element = ref.current?.firstChild
    if (fixed || !inside || !element) return

    const observer = new ResizeObserver(() => updateRight(areaRef.current))
    observer.observe(element)

    return () => observer.disconnect()
  }, [chart, ui, uiName, fixed, align, right, inside, area])

  if (!area && !fixed) return null

  return (
    <HorizontalContainer ref={ref} {...rest}>
      {children}
    </HorizontalContainer>
  )
}

export default memo(Container)
