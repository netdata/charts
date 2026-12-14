import { memo, useLayoutEffect, useRef, useState } from "react"
import styled from "styled-components"
import { Button, Drop, TextNano } from "@netdata/netdata-ui"
import { useAttributeValue, useChart, useChartUI } from "@/components/provider"
import { Item, Panel, dropProps, useMenuNavigation } from "@/components/modern/menu"
import { StyledHighlight, Divider } from "./surface"
import usePeriodText from "./usePeriodText"
import { zoomToRange } from "./zoomIn"

const narrowWidth = 560

const ActionButton = styled(Button).attrs({
  type: "button",
  small: true,
  neutral: true,
  flavour: "borderless",
  textTransform: "none",
})`
  pointer-events: all;
`

const useChartWidth = (id, uiName) => {
  const ui = useChartUI(uiName)
  const [width, setWidth] = useState(() => ui.getChartWidth())

  useLayoutEffect(
    () => ui.on(`overlayedAreaChanged:${id}`, () => setWidth(ui.getChartWidth())),
    [ui, id]
  )

  return width
}

const useFitsWideBar = ({ ref, width, labels }) => {
  const [measured, setMeasured] = useState({ labels, width: 0 })
  const wideWidth = measured.labels === labels ? measured.width : 0
  const fits = width >= Math.max(narrowWidth, wideWidth)

  useLayoutEffect(() => {
    const element = ref.current
    if (!fits || !element) return

    const measure = () =>
      setMeasured(prev =>
        prev.labels === labels && prev.width === element.offsetWidth
          ? prev
          : { labels, width: element.offsetWidth }
      )
    measure()

    const observer = new ResizeObserver(measure)
    observer.observe(element)

    return () => observer.disconnect()
  }, [fits, labels])

  return fits
}

const useActions = ({ id, range, period, rangeActions }) => {
  const chart = useChart()

  return [
    ...(rangeActions({ chart, range, period }) || []),
    { id: "zoom", label: `Zoom to ${period}`, onSelect: () => zoomToRange(chart, id) },
  ]
}

const RangeMenu = ({ target, actions, onClose }) => {
  const chart = useChart()
  const { ref, onKeyDown } = useMenuNavigation("range-bar-menu")

  return (
    <Drop
      target={target}
      onEsc={onClose}
      onClickOutside={onClose}
      data-toolbox={chart.getId()}
      {...dropProps}
      align={{ bottom: "top", right: "right" }}
      margin={[0, 0, 1]}
      stretch={false}
    >
      <Panel ref={ref} role="menu" data-testid="range-bar-menu" onKeyDown={onKeyDown}>
        {actions.map(action => (
          <Item
            key={action.id}
            data-testid={`range-bar-action-${action.id}`}
            onClick={() => {
              onClose()
              action.onSelect()
            }}
          >
            {action.label}
          </Item>
        ))}
      </Panel>
    </Drop>
  )
}

const NarrowRangeBar = ({ period, actions }) => {
  const [target, setTarget] = useState(null)
  const [open, setOpen] = useState(false)

  return (
    <>
      <ActionButton
        ref={setTarget}
        label={period}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        data-testid="range-bar-period"
      />
      {open && target && (
        <RangeMenu target={target} actions={actions} onClose={() => setOpen(false)} />
      )}
    </>
  )
}

const WideRangeBar = ({ period, actions }) => (
  <>
    <TextNano strong data-testid="range-bar-period">
      {period}
    </TextNano>
    <Divider />
    {actions.map(action => (
      <ActionButton
        key={action.id}
        label={action.label}
        onClick={() => action.onSelect()}
        data-testid={`range-bar-action-${action.id}`}
      />
    ))}
  </>
)

const RangeBar = ({ id, uiName, rangeActions }) => {
  const { range } = useAttributeValue("overlays")[id]
  const period = usePeriodText(range)
  const actions = useActions({ id, range, period, rangeActions })
  const width = useChartWidth(id, uiName)
  const ref = useRef()
  const labels = [period, ...actions.map(action => action.label)].join("\n")

  const Layout = useFitsWideBar({ ref, width, labels }) ? WideRangeBar : NarrowRangeBar

  return (
    <StyledHighlight ref={ref} data-testid="range-bar">
      <Layout period={period} actions={actions} />
    </StyledHighlight>
  )
}

export default memo(RangeBar)
