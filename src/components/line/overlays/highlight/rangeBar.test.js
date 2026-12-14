import { act, screen, within } from "@testing-library/react"
import "@testing-library/jest-dom"
import { makeTestChart, renderWithChart } from "@jest/testUtilities"
import systemLoadLine from "../../../../../fixtures/systemLoadLine"
import { Line } from "@/components/line"

const after = 1729763400
const before = 1729763460
const wide = 800
const narrow = 400

const hostActions = onSelect => [
  { id: "explain", label: "Explain this period", onSelect: onSelect.explain },
  { id: "share", label: "Share this period", onSelect: onSelect.share },
]

const tick = () => new Promise(resolve => setTimeout(resolve, 0))
const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve))

const renderBar = async ({ range = [after, before], width = wide, attributes = {} } = {}) => {
  const { chart } = makeTestChart({
    attributes: {
      designFlavour: "modern",
      focused: false,
      overlays: { highlight: { type: "highlight", range } },
      ...attributes,
    },
  })
  await act(async () => {
    chart.doneFetch(systemLoadLine[0])
    await tick()
  })
  const result = renderWithChart(<Line />, { chart })
  await act(tick)

  chart.getUI().getChartWidth = () => width
  chart.getUI().getXAxisRange = () => [range[0] * 1000, range[1] * 1000]
  await act(nextFrame)

  act(() => {
    chart.getUI().trigger("overlayedAreaChanged:highlight", { from: 10, width: 100 })
  })

  return result
}

const periodOf = (chart, [start, end]) =>
  `${chart.formatTime(start * 1000)}–${chart.formatTime(end * 1000)}`

describe("range bar", () => {
  it("stays on screen while the chart is not focused", async () => {
    await renderBar({ attributes: { rangeActions: () => [] } })

    expect(screen.getByTestId("range-bar")).toBeInTheDocument()
  })

  it("names the period as start–end without the Range caption", async () => {
    const { chart } = await renderBar({ attributes: { rangeActions: () => [] } })

    expect(screen.getByTestId("range-bar-period")).toHaveTextContent(
      periodOf(chart, [after, before])
    )
    expect(screen.queryByText("Range")).not.toBeInTheDocument()
  })

  it("offers the host actions then Zoom to the period, in that order", async () => {
    const onSelect = { explain: jest.fn(), share: jest.fn() }
    const { chart } = await renderBar({ attributes: { rangeActions: () => hostActions(onSelect) } })

    const labels = ["explain", "share", "zoom"].map(
      id => screen.getByTestId(`range-bar-action-${id}`).textContent
    )

    expect(labels).toEqual([
      "Explain this period",
      "Share this period",
      `Zoom to ${periodOf(chart, [after, before])}`,
    ])
  })

  it("calls a host action's onSelect once with no arguments", async () => {
    const onSelect = { explain: jest.fn(), share: jest.fn() }
    const { user } = await renderBar({ attributes: { rangeActions: () => hostActions(onSelect) } })

    await user.click(screen.getByTestId("range-bar-action-explain"))

    expect(onSelect.explain).toHaveBeenCalledTimes(1)
    expect(onSelect.explain).toHaveBeenCalledWith()
    expect(onSelect.share).not.toHaveBeenCalled()
  })

  it("passes the chart, the range in seconds and the period to rangeActions", async () => {
    const rangeActions = jest.fn(() => [])
    const { chart } = await renderBar({ attributes: { rangeActions } })

    expect(rangeActions).toHaveBeenLastCalledWith({
      chart,
      range: [after, before],
      period: periodOf(chart, [after, before]),
    })
  })

  it("offers only Zoom to the period when the host has no actions", async () => {
    const { chart } = await renderBar({ attributes: { rangeActions: () => [] } })

    const actions = screen.getAllByTestId(/^range-bar-action-/)

    expect(actions).toHaveLength(1)
    expect(actions[0]).toHaveTextContent(`Zoom to ${periodOf(chart, [after, before])}`)
  })

  it("zooms to the range like the zoom-in button", async () => {
    const { chart, user } = await renderBar({ attributes: { rangeActions: () => [] } })

    await user.click(screen.getByTestId("range-bar-action-zoom"))

    expect(chart.getAttribute("after")).toBe(after)
    expect(chart.getAttribute("before")).toBe(before)
    expect(chart.getAttribute("overlays").highlight).toBeUndefined()
  })

  it("does not show the correlation button", async () => {
    await renderBar({ attributes: { rangeActions: () => [], hasCorrelation: true, focused: true } })

    expect(screen.queryByTestId("highlight-correlations")).not.toBeInTheDocument()
  })

  it("folds the actions into a menu behind the period on a narrow chart", async () => {
    const onSelect = { explain: jest.fn(), share: jest.fn() }
    const { chart, user } = await renderBar({
      width: narrow,
      attributes: { rangeActions: () => hostActions(onSelect) },
    })

    expect(screen.queryByTestId(/^range-bar-action-/)).not.toBeInTheDocument()

    await user.click(screen.getByTestId("range-bar-period"))

    const menu = screen.getByTestId("range-bar-menu")
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map(item => item.textContent)
    ).toEqual([
      "Explain this period",
      "Share this period",
      `Zoom to ${periodOf(chart, [after, before])}`,
    ])
  })

  it("closes the narrow menu after an action is chosen", async () => {
    const onSelect = { explain: jest.fn(), share: jest.fn() }
    const { user } = await renderBar({
      width: narrow,
      attributes: { rangeActions: () => hostActions(onSelect) },
    })

    await user.click(screen.getByTestId("range-bar-period"))
    await user.click(screen.getByTestId("range-bar-action-share"))

    expect(onSelect.share).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId("range-bar-menu")).not.toBeInTheDocument()
  })

  describe("when the bar changes size", () => {
    const observers = []
    const OriginalResizeObserver = window.ResizeObserver
    const offsetWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth")

    beforeEach(() => {
      window.ResizeObserver = class {
        constructor(callback) {
          this.callback = callback
          observers.push(this)
        }
        observe() {}
        disconnect() {
          observers.splice(observers.indexOf(this), 1)
        }
      }
      Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
        configurable: true,
        get() {
          if (this.dataset.testid !== "range-bar") return 0
          return this.querySelector('[data-testid^="range-bar-action-"]') ? 600 : 150
        },
      })
    })

    afterEach(() => {
      window.ResizeObserver = OriginalResizeObserver
      Object.defineProperty(HTMLElement.prototype, "offsetWidth", offsetWidth)
      observers.length = 0
    })

    it("keeps the wide bar inside the chart after a narrow chart widens", async () => {
      const { chart } = await renderBar({
        width: narrow,
        attributes: { rangeActions: () => hostActions({}) },
      })

      chart.getUI().getChartWidth = () => 900
      act(() => {
        chart.getUI().trigger("overlayedAreaChanged:highlight", { from: 10, width: 100 })
      })
      act(() => observers.forEach(observer => observer.callback([])))

      expect(screen.getByTestId("range-bar").parentElement.style.right).toBe("calc(100% - 600px)")
    })
  })

  describe("when the wide bar is wider than the chart", () => {
    const offsetWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth")
    let wideBarWidth

    const resizeChart = (chart, width) => {
      chart.getUI().getChartWidth = () => width
      act(() => {
        chart.getUI().trigger("overlayedAreaChanged:highlight", { from: 10, width: 100 })
      })
    }

    const actionIds = () =>
      screen.queryAllByTestId(/^range-bar-action-/).map(action => action.dataset.testid)

    beforeEach(() => {
      Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
        configurable: true,
        get() {
          if (this.dataset.testid !== "range-bar") return 0
          return this.querySelector('[data-testid^="range-bar-action-"]') ? wideBarWidth : 150
        },
      })
    })

    afterEach(() => {
      Object.defineProperty(HTMLElement.prototype, "offsetWidth", offsetWidth)
    })

    it("folds the actions into the menu when the wide bar does not fit", async () => {
      wideBarWidth = 698
      await renderBar({ width: 613, attributes: { rangeActions: () => hostActions({}) } })

      expect(actionIds()).toEqual([])
      expect(screen.getByTestId("range-bar-period")).toHaveAttribute("aria-haspopup", "menu")
    })

    it("shows every action again once the chart is wide enough for the wide bar", async () => {
      wideBarWidth = 698
      const { chart } = await renderBar({
        width: 613,
        attributes: { rangeActions: () => hostActions({}) },
      })
      expect(actionIds()).toEqual([])

      resizeChart(chart, 914)

      expect(actionIds()).toEqual([
        "range-bar-action-explain",
        "range-bar-action-share",
        "range-bar-action-zoom",
      ])
    })

    it("keeps the wide bar when it fits a chart wider than the narrow limit", async () => {
      wideBarWidth = 500
      await renderBar({ width: 613, attributes: { rangeActions: () => hostActions({}) } })

      expect(actionIds()).toEqual([
        "range-bar-action-explain",
        "range-bar-action-share",
        "range-bar-action-zoom",
      ])
    })

    it("measures the wide bar again when its labels change", async () => {
      wideBarWidth = 698
      const { chart } = await renderBar({
        width: 613,
        attributes: { rangeActions: () => hostActions({}) },
      })
      expect(actionIds()).toEqual([])

      wideBarWidth = 500
      act(() =>
        chart.updateAttribute("overlays", {
          highlight: { type: "highlight", range: [after, after + 86400] },
        })
      )

      expect(actionIds()).toHaveLength(3)
    })
  })

  it("shows both dates when the range spans two days", async () => {
    const range = [after, after + 86400]
    const { chart } = await renderBar({ range, attributes: { rangeActions: () => [] } })

    const stamp = seconds =>
      `${chart.formatDate(seconds * 1000)} ${chart.formatTime(seconds * 1000)}`

    expect(screen.getByTestId("range-bar-period")).toHaveTextContent(
      `${stamp(range[0])}–${stamp(range[1])}`
    )
  })

  it("stays in the DOM while the marked range is outside the visible window", async () => {
    const { chart } = makeTestChart({
      attributes: { designFlavour: "modern", chartLibrary: "uplot", rangeActions: () => [] },
    })
    await act(async () => {
      chart.doneFetch(systemLoadLine[0])
      await tick()
    })
    renderWithChart(<Line />, { chart })
    await act(tick)

    const [windowAfter] = chart.getUI().getXAxisRange()
    const range = [windowAfter / 1000 - 600, windowAfter / 1000 - 300]
    act(() =>
      chart.updateAttribute("overlays", {
        ...chart.getAttribute("overlays"),
        highlight: { type: "highlight", range },
      })
    )
    await act(nextFrame)
    await act(nextFrame)

    expect(screen.getByTestId("range-bar")).toBeInTheDocument()
  })

  it("keeps the old bar, shown only while focused, when rangeActions is null", async () => {
    const { chart } = await renderBar()

    expect(screen.queryByTestId("range-bar")).not.toBeInTheDocument()
    expect(screen.queryByText("Range")).not.toBeInTheDocument()

    act(() => chart.updateAttribute("focused", true))

    expect(screen.getByText("Range")).toBeInTheDocument()
    expect(screen.queryByTestId("range-bar")).not.toBeInTheDocument()
  })
})
