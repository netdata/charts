import { useRef } from "react"
import styled from "styled-components"
import { Flex, focusRingAt, getColor } from "@netdata/netdata-ui"
import { useChart, useAttributeValue, useIsModern } from "@/components/provider"

const minDrawerHeight = 150
const maxDrawerHeight = 600
const minChartHeight = 200
const smallStep = 16
const largeStep = 80

const clampDrawerHeight = height => Math.max(minDrawerHeight, Math.min(maxDrawerHeight, height))

const ResizableBar = styled(Flex).attrs({ padding: [3, 0], height: 2 })`
  cursor: row-resize;
  background: transparent;
  position: relative;

  &::before {
    content: "";
    position: absolute;
    top: 50%;
    left: 50%;
    right: 0;
    height: 2px;
    width: 30%;
    background: ${({ theme }) => getColor("borderSecondary")({ theme })};
    transform: translate(-50%, -50%);
    transition: height 0.2s ease;
  }

  ${focusRingAt({ offset: -2 })}

  &:hover::before {
    height: 4px;
    background: ${({ theme }) => getColor("primary")({ theme })};
  }
`

const Separator = () => {
  const chart = useChart()
  const expandedHeight = useAttributeValue("expandedHeight")
  const currentHeight = parseInt(chart.getAttribute("height") || "400")
  const isModern = useIsModern()
  const startYRef = useRef(null)

  const applyResize = (drawerHeight, chartHeight) => {
    chart.updateAttribute("expandedHeight", drawerHeight)
    chart.updateAttribute("height", Math.max(minChartHeight, chartHeight))
    chart.trigger("resize")
  }

  const handleKeyDown = e => {
    const step = e.shiftKey ? largeStep : smallStep
    const drawerHeight = chart.getAttribute("expandedHeight")
    const chartHeight = parseInt(chart.getAttribute("height") || "400")
    const nextByKey = {
      ArrowUp: drawerHeight + step,
      ArrowDown: drawerHeight - step,
      Home: minDrawerHeight,
      End: maxDrawerHeight,
    }
    if (!(e.key in nextByKey)) return

    e.preventDefault()
    const next = clampDrawerHeight(nextByKey[e.key])
    applyResize(next, chartHeight - (next - drawerHeight))
  }

  const handleMouseDown = e => {
    e.preventDefault()
    startYRef.current = e.clientY

    const handleMouseMove = e => {
      const delta = e.clientY - startYRef.current

      applyResize(clampDrawerHeight(expandedHeight - delta), currentHeight + delta)
    }

    const handleMouseUp = () => {
      document.removeEventListener("mousemove", handleMouseMove)
      document.removeEventListener("mouseup", handleMouseUp)
      document.body.style.cursor = ""
      startYRef.current = null
    }

    document.addEventListener("mousemove", handleMouseMove)
    document.addEventListener("mouseup", handleMouseUp)
    document.body.style.cursor = "row-resize"
  }

  if (!isModern) return <ResizableBar onMouseDown={handleMouseDown} />

  return (
    <ResizableBar
      onMouseDown={handleMouseDown}
      onKeyDown={handleKeyDown}
      tabIndex={0}
      role="separator"
      aria-orientation="horizontal"
      aria-label="Resize details panel"
      aria-valuenow={expandedHeight}
      aria-valuemin={minDrawerHeight}
      aria-valuemax={maxDrawerHeight}
    />
  )
}

export default Separator
