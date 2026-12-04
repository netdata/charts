import { act, screen, waitFor, within } from "@testing-library/react"
import "@testing-library/jest-dom"
import { renderWithChart, makeTestChart } from "@jest/testUtilities"
import { makePayload, makeWave } from "../../../../fixtures/makeWavePayload"
import Drawer from "../index"
import { actions, tabs } from "../constants"
import { getCorrelationRequest } from "../correlate/useData"
import { getDrillDownRequest } from "../drillDown/useData"

const setDrillDownData = (chart, data) =>
  chart.updateAttributes({
    "drilldown.data": data,
    "drilldown.dataKey": getDrillDownRequest(chart).key,
  })

const payloadWith = rate =>
  makePayload({
    context: "anomaly.cpu",
    title: "CPU",
    unit: "percentage",
    dimensions: [
      {
        id: "user",
        values: makeWave({ center: 50, amplitude: 30 }),
        anomalyRates: Array.from({ length: 97 }, (_, index) => (index === 40 ? rate : 0)),
      },
    ],
  })

const peakOffset = (chart, from, to) => {
  const values = chart
    .getPayload()
    .all.slice(from, to + 1)
    .map((_, index) => chart.getDimensionValue("user", index + from))

  return values.indexOf(Math.max(...values))
}

const renderDrawer = async ({ rate = 0, attributes } = {}) => {
  const { chart } = makeTestChart({
    attributes: { designFlavour: "modern", locale: "en-US", chartLibrary: "uplot", ...attributes },
  })
  chart.doneFetch(payloadWith(rate))
  await waitFor(() => expect(chart.getPayload().all.length).toBeGreaterThan(0))
  const view = renderWithChart(<Drawer />, { chart })
  await screen.findByRole("tab", { name: "Overview" })
  return { ...view, chart }
}

describe("Modern drawer", () => {
  it("opens on the overview", async () => {
    await renderDrawer()

    expect(screen.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true")
    expect(screen.getByTestId("drawer-overview")).toBeInTheDocument()
  })

  it("keeps the classic drawer on compare", () => {
    renderWithChart(<Drawer />)

    expect(screen.queryByRole("tab", { name: "Overview" })).not.toBeInTheDocument()
    expect(screen.getByText("Compare").closest("button")).toBeInTheDocument()
  })

  it("switches the analysis from the tabs", async () => {
    const { chart, user } = await renderDrawer()

    await user.click(screen.getByRole("tab", { name: "Statistics" }))

    expect(chart.getAttribute("drawer.action")).toBe(actions.values)
    expect(screen.getByRole("tab", { name: "Statistics" })).toHaveAttribute("aria-selected", "true")
  })

  it("links the selected tab to the content panel it controls", async () => {
    const { user } = await renderDrawer()

    const panel = screen.getByRole("tabpanel")
    const tab = screen.getByRole("tab", { name: "Overview" })

    expect(panel).toHaveAttribute("aria-labelledby", tab.id)
    expect(tab).toHaveAttribute("aria-controls", panel.id)
    expect(panel).toContainElement(screen.getByTestId("drawer-overview"))

    await user.click(screen.getByRole("tab", { name: "Statistics" }))

    const statistics = screen.getByRole("tab", { name: "Statistics" })
    expect(screen.getByRole("tabpanel")).toHaveAttribute("aria-labelledby", statistics.id)
    expect(statistics).toHaveAttribute("aria-controls", screen.getByRole("tabpanel").id)
    expect(screen.getByRole("tab", { name: "Overview" })).not.toHaveAttribute("aria-controls")
  })

  it("switches more statistics from the header on the statistics tab", async () => {
    const { chart, user } = await renderDrawer()

    expect(screen.queryByRole("switch", { name: "More statistics" })).not.toBeInTheDocument()
    await user.click(screen.getByRole("tab", { name: "Statistics" }))
    await user.click(screen.getByRole("switch", { name: "More statistics" }))

    expect(chart.getAttribute("drawer.showAdvancedStats")).toBe(true)
    expect(screen.getByRole("switch", { name: "More statistics" })).toBeChecked()
  })

  it("shows the analysed window and keeps selection off until one exists", async () => {
    const { chart } = await renderDrawer()
    const { all } = chart.getPayload()
    const first = chart.formatTime(new Date(all[0][0]))

    const range = within(screen.getByRole("group", { name: "Analysed time range" }))

    expect(range.getByRole("button", { name: new RegExp(`^Window ${first}`) })).toHaveAttribute(
      "aria-pressed",
      "true"
    )
    expect(range.getByRole("button", { name: "Selection" })).toBeDisabled()
    expect(range.getByRole("button", { name: "Selection" })).toHaveAttribute(
      "title",
      "Drag on the chart to analyse a selection"
    )
  })

  it("describes the highest value when the window has no anomalies", async () => {
    await renderDrawer()

    expect(screen.getByTestId("drawer-overview-peak")).toHaveTextContent("Highest single dimension")
    expect(screen.getByTestId("drawer-overview-peak")).toHaveTextContent("user")
    expect(screen.getByTestId("drawer-overview-peak")).not.toHaveTextContent("Anomalies")
  })

  it("describes the anomalies when the window has them", async () => {
    await renderDrawer({ rate: 60 })

    expect(screen.getByTestId("drawer-overview-peak")).toHaveTextContent("Anomalies")
    expect(screen.getByTestId("drawer-overview-peak")).toHaveTextContent("60.0%")
  })

  it("selects the peak on the chart and analyses the selection", async () => {
    const { chart, user } = await renderDrawer({ rate: 60 })
    const at = chart.getPayload().all[40][0] / 1000

    await user.click(screen.getByRole("button", { name: "Jump to the peak" }))

    const [after, before] = chart.getAttribute("overlays").highlight.range
    expect(after).toBeLessThan(at)
    expect(before).toBeGreaterThan(at)
    expect(chart.getAttribute("drawer.tab")).toBe(tabs.selectedArea)
    expect(screen.getByRole("button", { name: /^Selection / })).toHaveAttribute(
      "aria-pressed",
      "true"
    )
  })

  it("finds the peak inside the selection and keeps a jump within it", async () => {
    const { chart, user } = await renderDrawer({ rate: 60, attributes: { abs: false } })
    const { all } = chart.getPayload()
    const range = [all[55][0] / 1000, all[90][0] / 1000]

    await act(async () => {
      chart.updateAttribute("overlays", {
        ...chart.getAttribute("overlays"),
        highlight: { range, type: "highlight" },
      })
      chart.updateAttribute("drawer.tab", tabs.selectedArea)
    })

    const peak = screen.getByTestId("drawer-overview-peak")
    expect(peak).toHaveTextContent("Highest single dimension")
    expect(peak).not.toHaveTextContent("Anomalies")
    expect(peak).toHaveTextContent(
      chart.formatTime(new Date(all[55 + peakOffset(chart, 55, 90)][0]))
    )

    await user.click(screen.getByRole("button", { name: "Jump to the peak" }))

    const [after, before] = chart.getAttribute("overlays").highlight.range
    expect(after).toBeGreaterThanOrEqual(range[0])
    expect(before).toBeLessThanOrEqual(range[1])
  })

  it("returns to the window from the scope control", async () => {
    const { chart, user } = await renderDrawer({ rate: 60 })

    await user.click(screen.getByRole("button", { name: "Jump to the peak" }))
    await user.click(screen.getByRole("button", { name: /^Window / }))

    expect(chart.getAttribute("drawer.tab")).toBe(tabs.window)
  })

  it("leaves the correlation scan until it is asked for", async () => {
    const { chart } = await renderDrawer()
    const related = screen.getByTestId("drawer-overview-related")

    expect(chart.getAttribute("correlate.loading")).toBe(false)
    expect(chart.getAttribute("correlate.requested")).toBe(false)
    expect(related).toHaveTextContent("Find metrics that changed")
    expect(related).not.toHaveTextContent("See all")
  })

  it("describes the scan as the metrics that changed the most, not as a comparison with the chart", async () => {
    await renderDrawer()
    const related = screen.getByTestId("drawer-overview-related")

    expect(related).toHaveTextContent("Changed the most")
    expect(related).toHaveTextContent(
      "Scan every metric for the ones that changed the most in this window."
    )
    expect(related).not.toHaveTextContent(/moved|together/i)
  })

  it("scans for related metrics on request", async () => {
    const { chart, user } = await renderDrawer()
    const loadingStates = []
    chart.onAttributeChange("correlate.loading", value => loadingStates.push(value))

    await user.click(screen.getByRole("button", { name: "Find metrics that changed" }))

    expect(chart.getAttribute("correlate.requested")).toBe(true)
    expect(loadingStates[0]).toBe(true)
    expect(screen.getByTestId("drawer-overview-related")).toHaveTextContent("See all")
  })

  it("shows how much each related metric changed", async () => {
    const { chart, user } = await renderDrawer({ attributes: { renderedAt: Date.now() } })
    const row = (context, weight, now, baseline) => ({
      id: `node,${context},used`,
      nm: `node,${context},used`,
      v: [
        [weight, weight, weight, weight, 1],
        [now, now, now, now, 1, 0],
        [baseline, baseline, baseline, baseline, 1, 0],
      ],
    })

    await user.click(screen.getByRole("button", { name: "Find metrics that changed" }))
    await act(() =>
      chart.updateAttributes({
        "correlate.dataKey": getCorrelationRequest(chart).key,
        "correlate.data": {
          request: { aggregations: { metrics: [{ group_by: ["node", "context", "dimension"] }] } },
          v_schema: { items: [{ name: "weight" }, { name: "timeframe" }, { name: "baseline" }] },
          result: [
            row("app.switches", 0.001, 146, 100),
            row("mem.faults", 0.002, 0, 3),
            row("app.threads", 0.003, 99.8, 100),
            row("disk.io", 0.004, 70, 100),
          ],
        },
      })
    )

    const related = screen.getByTestId("drawer-overview-related")
    expect(related).toHaveTextContent("app.switches+46.0%")
    expect(related).toHaveTextContent("mem.faults−100.0%")
    expect(related).toHaveTextContent("app.threads−0.2%")
    expect(related).not.toHaveTextContent("disk.io")
    expect(related).not.toHaveTextContent("99.")
  })

  it("keeps the related metrics after the correlate tab was opened", async () => {
    const { chart, user } = await renderDrawer()

    await user.click(screen.getByRole("tab", { name: "Correlate" }))
    await user.click(screen.getByRole("tab", { name: "Overview" }))

    expect(chart.getAttribute("correlate.requested")).toBe(true)
    expect(screen.getByTestId("drawer-overview-related")).toHaveTextContent("See all")
  })

  it("names the scope its sentence is about", async () => {
    const { chart, user } = await renderDrawer({ rate: 60 })
    const row = (name, share) => ({
      id: name,
      nm: name,
      v: [
        [share, share, share, share, 1],
        [share, share, share, share, 1, 0],
      ],
    })
    await act(() =>
      setDrillDownData(chart, {
        request: { aggregations: { metrics: [{ group_by: ["dimension"] }] } },
        v_schema: { items: [{ name: "weight" }, { name: "timeframe" }] },
        result: [row("user", 75), row("system", 25)],
      })
    )

    expect(screen.getByTestId("drawer-overview")).toHaveTextContent(
      "user is 75% of the total across dimensions in this window"
    )

    await user.click(screen.getByRole("button", { name: "Jump to the peak" }))
    await act(() =>
      setDrillDownData(chart, {
        request: { aggregations: { metrics: [{ group_by: ["dimension"] }] } },
        v_schema: { items: [{ name: "weight" }, { name: "timeframe" }] },
        result: [row("user", 75), row("system", 25)],
      })
    )

    expect(screen.getByTestId("drawer-overview")).toHaveTextContent(
      "user is 75% of the total across dimensions in this selection"
    )
  })

  it("shows shares with the same decimals as drill down", async () => {
    const { chart } = await renderDrawer()
    const row = name => ({
      id: name,
      nm: name,
      v: [
        [1, 1, 1, 1, 1],
        [1, 1, 1, 1, 1, 0],
      ],
    })
    await act(() =>
      setDrillDownData(chart, {
        request: { aggregations: { metrics: [{ group_by: ["dimension"] }] } },
        v_schema: { items: [{ name: "weight" }, { name: "timeframe" }] },
        result: [row("user"), row("system"), row("nice")],
      })
    )

    expect(screen.getByTestId("drawer-overview")).toHaveTextContent(
      "user is 33.33% of the total across dimensions in this window"
    )
    expect(screen.getByTestId("drawer-overview-contributors")).toHaveTextContent("user33.33%")
  })

  it("lists no top contributors when they differ in unit, and says why", async () => {
    const { chart } = makeTestChart({
      attributes: { designFlavour: "modern", locale: "en-US", chartLibrary: "uplot" },
    })
    chart.doneFetch(
      makePayload({
        context: "mixed",
        title: "Mixed",
        unit: "percentage",
        dimensions: [
          { id: "pct", values: makeWave({ center: 50, amplitude: 10 }) },
          { id: "rate", unit: "By/s", values: makeWave({ center: 50, amplitude: 10 }) },
        ],
      })
    )
    await waitFor(() => expect(chart.getPayload().all.length).toBeGreaterThan(0))
    renderWithChart(<Drawer />, { chart })
    await screen.findByRole("tab", { name: "Overview" })
    const row = (name, share) => ({
      id: name,
      nm: name,
      v: [
        [share, share, share, share, 1],
        [share, share, share, share, 1, 0],
      ],
    })
    await act(() =>
      setDrillDownData(chart, {
        request: { aggregations: { metrics: [{ group_by: ["dimension"] }] } },
        v_schema: { items: [{ name: "weight" }, { name: "timeframe" }] },
        result: [row("pct", 75), row("rate", 25)],
      })
    )

    const contributors = screen.getByTestId("drawer-overview-contributors")

    expect(contributors).toHaveTextContent(
      "These items have different units, so their shares can't be compared."
    )
    expect(contributors).not.toHaveTextContent("75%")
    expect(screen.getByTestId("drawer-overview")).not.toHaveTextContent("of the total across")
  })

  it("dates the analysed window when it spans days", async () => {
    const { chart } = makeTestChart({
      attributes: { designFlavour: "modern", locale: "en-US", chartLibrary: "uplot" },
    })
    const payload = payloadWith(0)
    payload.result.data[0][0] -= 24 * 60 * 60 * 1000
    chart.doneFetch(payload)
    await waitFor(() => expect(chart.getPayload().all.length).toBeGreaterThan(0))
    renderWithChart(<Drawer />, { chart })
    const { all } = chart.getPayload()
    const first = new Date(all[0][0])
    const last = new Date(all[all.length - 1][0])

    expect(
      await screen.findByRole("button", {
        name: `Window ${chart.formatDate(first)} ${chart.formatTime(first)} – ${chart.formatDate(
          last
        )} ${chart.formatTime(last)}`,
      })
    ).toBeInTheDocument()
  })

  it("moves between the tabs with the arrow keys and keeps one tab stop", async () => {
    const { chart, user } = await renderDrawer()
    const tabs = screen.getAllByRole("tab")

    expect(tabs.map(tab => tab.tabIndex)).toEqual([0, -1, -1, -1, -1])

    tabs[0].focus()
    await user.keyboard("{ArrowRight}")

    expect(screen.getByRole("tab", { name: "Compare" })).toHaveFocus()
    expect(chart.getAttribute("drawer.action")).toBe(actions.compare)
    expect(screen.getByRole("tab", { name: "Compare" })).toHaveAttribute("tabindex", "0")

    await user.keyboard("{ArrowLeft}")
    expect(screen.getByRole("tab", { name: "Overview" })).toHaveFocus()

    await user.keyboard("{ArrowLeft}")
    expect(screen.getByRole("tab", { name: "Correlate" })).toHaveFocus()

    await user.keyboard("{ArrowRight}")
    expect(screen.getByRole("tab", { name: "Overview" })).toHaveFocus()
  })

  it("leaves the disabled selection out of the tab order in the range group", async () => {
    const { user } = await renderDrawer()
    const window = screen.getByRole("button", { name: /^Window/ })

    window.focus()
    await user.tab()

    expect(screen.getByRole("button", { name: "Selection" })).not.toHaveFocus()
    expect(window).not.toHaveFocus()
  })
})
