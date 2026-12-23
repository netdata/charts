import { act, fireEvent, screen, within } from "@testing-library/react"
import "@testing-library/jest-dom"
import { makeTestChart, renderWithChart } from "@jest/testUtilities"
import systemLoadLine from "../../../../../fixtures/systemLoadLine"
import { Line } from "@/components/line"
import { getDateDiff } from "@/components/line/indicators"

const after = 1729763400
const before = 1729763460

const hostActions = onSelect => [
  { id: "explain", label: "Explain this period", onSelect: onSelect.explain },
  { id: "share", label: "Share this period", onSelect: onSelect.share },
]

const tick = () => new Promise(resolve => setTimeout(resolve, 0))
const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve))

const renderPanel = async ({ range = [after, before], attributes = {} } = {}) => {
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

  chart.getUI().getXAxisRange = () => [range[0] * 1000, range[1] * 1000]
  await act(nextFrame)

  act(() => {
    chart.getUI().trigger("overlayedAreaChanged:highlight", { from: 10, width: 100 })
  })

  return result
}

const renderFocused = async options => {
  const result = await renderPanel(options)
  act(() => result.chart.updateAttribute("focused", true))
  return result
}

const periodOf = (chart, [start, end]) =>
  `${chart.formatTime(start * 1000)}–${chart.formatTime(end * 1000)}`

const openMenu = async user => {
  await user.click(screen.getByTestId("highlight-actions"))
  return screen.getByRole("menu")
}

const choose = (menu, name) => fireEvent.click(within(menu).getByRole("menuitem", { name }))

const itemLabels = menu =>
  within(menu)
    .getAllByRole("menuitem")
    .map(item => item.textContent)

describe("highlight panel", () => {
  it("is hidden while the chart is not focused", async () => {
    const { chart } = await renderPanel({ attributes: { rangeActions: () => [] } })

    expect(screen.queryByText(/^Range/)).not.toBeInTheDocument()
    expect(screen.queryByText(periodOf(chart, [after, before]))).not.toBeInTheDocument()
    expect(screen.queryByTestId("highlight-actions")).not.toBeInTheDocument()
  })

  it("names the duration in the caption and the start–end below it", async () => {
    const { chart } = await renderFocused()

    expect(screen.getByText("Range").parentElement.textContent).toBe(
      `Range · ${getDateDiff(after, before)}`
    )
    expect(screen.getByText(periodOf(chart, [after, before]))).toBeInTheDocument()
  })

  it("has no correlation button of its own", async () => {
    await renderFocused({ attributes: { hasCorrelation: true } })

    expect(screen.queryByTestId("highlight-correlations")).not.toBeInTheDocument()
  })

  it("opens a menu from the more button", async () => {
    const { user } = await renderFocused()
    const button = screen.getByTestId("highlight-actions")

    expect(button).toHaveAttribute("aria-haspopup", "menu")
    expect(button).toHaveAttribute("aria-expanded", "false")

    await openMenu(user)

    expect(button).toHaveAttribute("aria-expanded", "true")
  })

  it("lists the host actions verbatim, then Zoom to selection and Clear highlight", async () => {
    const { user } = await renderFocused({
      attributes: { rangeActions: () => hostActions({}) },
    })

    expect(itemLabels(await openMenu(user))).toEqual([
      "Explain this period",
      "Share this period",
      "Zoom to selection",
      "Clear highlight",
    ])
  })

  it("renders a heading above a group of host actions, ahead of the ungrouped ones", async () => {
    const { user } = await renderFocused({
      attributes: {
        rangeActions: () => [
          { id: "a", label: "Explain this range", group: "Netdata AI", onSelect: jest.fn() },
          { id: "b", label: "Find the likely cause", group: "Netdata AI", onSelect: jest.fn() },
          { id: "c", label: "What changed", onSelect: jest.fn() },
        ],
      },
    })

    const menu = await openMenu(user)
    const heading = within(menu).getByText("Netdata AI")

    expect(within(menu).getAllByText("Netdata AI")).toHaveLength(1)
    expect(itemLabels(menu).slice(0, 3)).toEqual([
      "Explain this range",
      "Find the likely cause",
      "What changed",
    ])
    expect(
      heading.compareDocumentPosition(screen.getByTestId("highlight-action-a")) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    expect(
      heading.compareDocumentPosition(screen.getByTestId("highlight-action-c")) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })

  it("renders an action's icon", async () => {
    const { user } = await renderFocused({
      attributes: {
        rangeActions: () => [
          {
            id: "a",
            label: "Explain this range",
            icon: <span data-testid="ai-icon" />,
            onSelect: jest.fn(),
          },
        ],
      },
    })

    await openMenu(user)

    expect(
      within(screen.getByTestId("highlight-action-a")).getByTestId("ai-icon")
    ).toBeInTheDocument()
  })

  it("passes the chart, the range in seconds and the period to rangeActions", async () => {
    const rangeActions = jest.fn(() => [])
    const { chart, user } = await renderFocused({ attributes: { rangeActions } })

    await openMenu(user)

    expect(rangeActions).toHaveBeenLastCalledWith({
      chart,
      range: [after, before],
      period: periodOf(chart, [after, before]),
    })
  })

  it("calls the chosen host action and closes the menu", async () => {
    const onSelect = { explain: jest.fn(), share: jest.fn() }
    const { user } = await renderFocused({
      attributes: { rangeActions: () => hostActions(onSelect) },
    })

    const menu = await openMenu(user)
    choose(menu, "Share this period")

    expect(onSelect.share).toHaveBeenCalledTimes(1)
    expect(onSelect.explain).not.toHaveBeenCalled()
    expect(screen.queryByRole("menu")).not.toBeInTheDocument()
  })

  it("zooms to the range", async () => {
    const { chart, user } = await renderFocused()

    const menu = await openMenu(user)
    choose(menu, "Zoom to selection")

    expect(chart.getAttribute("after")).toBe(after)
    expect(chart.getAttribute("before")).toBe(before)
    expect(chart.getAttribute("overlays").highlight).toBeUndefined()
  })

  it("clears the highlight on this and synced charts and goes away", async () => {
    const { chart, user } = await renderFocused()
    const peer = chart.sdk.makeChart({
      attributes: { overlays: { highlight: { type: "highlight", range: [after, before] } } },
    })
    chart.sdk.appendChild(peer)

    const menu = await openMenu(user)
    choose(menu, "Clear highlight")

    expect(chart.getAttribute("overlays").highlight).toBeUndefined()
    expect(peer.getAttribute("overlays").highlight).toBeUndefined()
    expect(screen.queryByRole("menu")).not.toBeInTheDocument()
    expect(screen.queryByTestId("highlight-actions")).not.toBeInTheDocument()
  })

  it("runs metrics correlation with the chart and range when correlation is available", async () => {
    const { chart, user } = await renderFocused({ attributes: { hasCorrelation: true } })
    const onCorrelation = jest.fn()
    chart.sdk.on("correlation", onCorrelation)

    const menu = await openMenu(user)
    expect(itemLabels(menu)).toEqual([
      "Metrics correlation",
      "Zoom to selection",
      "Clear highlight",
    ])
    choose(menu, "Metrics correlation")

    expect(onCorrelation).toHaveBeenCalledTimes(1)
    const [correlatedChart, correlatedRange] = onCorrelation.mock.calls[0]
    expect(correlatedChart).toBe(chart)
    expect(correlatedRange).toEqual([after, before])
    expect(screen.queryByRole("menu")).not.toBeInTheDocument()
  })

  it("disables metrics correlation for a range under 15 seconds", async () => {
    const { chart, user } = await renderFocused({
      range: [after, after + 10],
      attributes: { hasCorrelation: true },
    })
    const onCorrelation = jest.fn()
    chart.sdk.on("correlation", onCorrelation)

    const menu = await openMenu(user)
    const item = within(menu).getByRole("menuitem", { name: "Metrics correlation" })

    expect(item).toBeDisabled()
    fireEvent.click(item)
    expect(onCorrelation).not.toHaveBeenCalled()
  })

  it("offers only Zoom to selection and Clear highlight without host actions or correlation", async () => {
    const { user } = await renderFocused()

    expect(itemLabels(await openMenu(user))).toEqual(["Zoom to selection", "Clear highlight"])
  })

  it("comes back closed after the chart loses focus with the menu open", async () => {
    const { chart, user } = await renderFocused()

    await openMenu(user)
    act(() => chart.updateAttribute("focused", false))
    act(() => chart.updateAttribute("focused", true))

    expect(screen.getByTestId("highlight-actions")).toHaveAttribute("aria-expanded", "false")
    expect(screen.queryByRole("menu")).not.toBeInTheDocument()
  })

  it("stays while its menu is open and the pointer moves onto the menu", async () => {
    const { chart } = await renderPanel()

    fireEvent.mouseOver(screen.getByTestId("chartContentWrapper"))
    fireEvent.click(screen.getByTestId("highlight-actions"))
    const menu = screen.getByRole("menu")
    fireEvent.mouseOut(screen.getByTestId("highlight-actions"), {
      relatedTarget: within(menu).getByRole("menuitem", { name: "Zoom to selection" }),
    })

    expect(chart.getAttribute("focused")).toBe(true)
    expect(screen.getByTestId("highlight-actions")).toBeInTheDocument()
    expect(screen.getByRole("menu")).toBeInTheDocument()
  })
})
