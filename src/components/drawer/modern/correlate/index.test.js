import { act, fireEvent, screen, waitFor, within } from "@testing-library/react"
import "@testing-library/jest-dom"
import userEvent from "@testing-library/user-event"
import { Box } from "@netdata/netdata-ui"
import { renderWithChart, makeTestChart } from "@jest/testUtilities"
import Correlate from "./index"
import DrawerTable from "../table"
import { changeColumn, correlationColumn, nameColumn, sparklineColumn } from "./columns"
import { getCorrelationRequest } from "../../correlate/useData"

const row = (context, weight, now, baseline) => ({
  id: `node,${context},used`,
  nm: `node,${context},used`,
  v: [
    [weight, weight, weight, weight, 1],
    [now, now, now, now, 1, 0],
    [baseline, baseline, baseline, baseline, 1, 0],
  ],
})

const dimensionRow = (context, dimension, weight, now, baseline) => ({
  id: `node,${context},${dimension}`,
  nm: `Node,${context},${dimension}`,
  v: [
    [weight, weight, weight, weight, 1],
    [now, now, now, now, 1, 0],
    [baseline, baseline, baseline, baseline, 1, 0],
  ],
})

const response = result => ({
  request: { aggregations: { metrics: [{ group_by: ["node", "context", "dimension"] }] } },
  v_schema: { items: [{ name: "weight" }, { name: "timeframe" }, { name: "baseline" }] },
  result,
})

const renderCorrelate = async ({ attributes } = {}) => {
  const { chart } = makeTestChart({
    attributes: { designFlavour: "modern", renderedAt: Date.now(), locale: "en-US", ...attributes },
  })
  const view = renderWithChart(
    <Box height="400px">
      <Correlate />
    </Box>,
    { chart }
  )
  return { ...view, chart }
}

const setData = (chart, result) =>
  act(async () => {
    chart.updateAttribute("correlate.loading", false)
    chart.updateAttribute("correlate.error", null)
    chart.updateAttributes({
      "correlate.data": response(result),
      "correlate.dataKey": getCorrelationRequest(chart).key,
    })
  })

const tooltipDelay = 1000

const hoverTooltip = async target => {
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
  await act(() => user.hover(target))
  act(() => jest.advanceTimersByTime(tooltipDelay))
}

const infoIcon = header =>
  header.closest("[data-testid='netdata-table-header-cell-label-container']").lastElementChild
    .firstElementChild

describe("Modern correlate", () => {
  afterEach(() => jest.useRealTimers())

  it("summarises what was found in one quiet line", async () => {
    const { chart } = await renderCorrelate()
    await setData(chart, [row("app.switches", 0.001, 146, 100), row("mem.faults", 0.002, 5, 3)])

    expect(screen.getByTestId("drawer-correlate-summary")).toHaveTextContent(
      "2 dimensions across 2 contexts"
    )
  })

  it("shows signed changes with a real minus sign", () => {
    const dimension = (rowId, percentChange) => ({ rowId, kind: "dimension", percentChange })
    const { chart } = makeTestChart({ attributes: { locale: "en-US" } })

    renderWithChart(
      <DrawerTable
        dataColumns={[changeColumn(chart)]}
        data={[dimension("a", 46), dimension("b", 0), dimension("c", -30)]}
        getRowId={item => item.rowId}
      />,
      { chart }
    )

    expect(screen.getAllByTestId("drawer-correlate-change").map(el => el.textContent)).toEqual([
      "+46.0%",
      "0.0%",
      "−30.0%",
    ])
  })

  describe("column meaning", () => {
    const dimension = overrides => ({
      rowId: "a",
      kind: "dimension",
      percentChange: 0,
      baselineAvg: 10,
      ...overrides,
    })

    const renderColumns = data => {
      const { chart } = makeTestChart({ attributes: { locale: "en-US" } })

      return renderWithChart(
        <DrawerTable
          dataColumns={[
            nameColumn(),
            correlationColumn(chart),
            changeColumn(chart),
            sparklineColumn(),
          ]}
          data={data}
          getRowId={item => item.rowId}
        />,
        { chart }
      )
    }

    it("calls the sparkline value Latest", () => {
      renderColumns([dimension()])

      expect(screen.getByText("Latest")).toBeInTheDocument()
      expect(screen.queryByText("Value")).not.toBeInTheDocument()
    })

    it.each([
      ["Metric", /node and context it belongs to/],
      [
        "Correlation",
        /Rank among all scanned metrics.*Volume method.*100% is the biggest change.*not a correlation or a size/,
      ],
      ["Change", /period right before it/],
      ["Latest", /last point of the trend line/],
      ["Trend", /values across the selected window/],
    ])("explains the %s header through its info icon", async (header, sentence) => {
      jest.useFakeTimers()
      renderColumns([dimension()])

      await hoverTooltip(infoIcon(screen.getByText(header)))

      expect(await screen.findByText(sentence)).toBeInTheDocument()
    })

    it.each([
      ["Metric", /node and context it belongs to/],
      ["Correlation", /Rank among all scanned metrics/],
      ["Change", /period right before it/],
      ["Latest", /last point of the trend line/],
      ["Trend", /values across the selected window/],
    ])("opens no tooltip when the %s header text is hovered", async (header, sentence) => {
      jest.useFakeTimers()
      renderColumns([dimension()])

      await hoverTooltip(screen.getByText(header))

      expect(screen.queryByText(sentence)).not.toBeInTheDocument()
    })

    it("names the active method in the Correlation explanation", async () => {
      const { chart } = makeTestChart({ attributes: { locale: "en-US" } })
      chart.updateAttribute("correlate.method", "ks2")
      jest.useFakeTimers()
      renderWithChart(
        <DrawerTable
          dataColumns={[correlationColumn(chart)]}
          data={[dimension()]}
          getRowId={item => item.rowId}
        />,
        { chart }
      )

      await hoverTooltip(infoIcon(screen.getByText("Correlation")))

      expect(await screen.findByText(/KS2 method: how unlikely it is/)).toBeInTheDocument()
    })

    it("explains why a missing baseline shows n/a", async () => {
      jest.useFakeTimers()
      renderColumns([dimension({ baselineAvg: 0 })])

      await hoverTooltip(screen.getByText("n/a"))

      expect(await screen.findByText(/average was 0 in the period before/)).toBeInTheDocument()
    })

    it("shows n/a instead of 0% when there is no baseline", () => {
      renderColumns([dimension({ baselineAvg: 0 }), dimension({ rowId: "b", baselineAvg: 5 })])

      expect(screen.getAllByTestId("drawer-correlate-change").map(el => el.textContent)).toEqual([
        "n/a",
        "0.0%",
      ])
    })
  })

  it("toggles every context from the chip", async () => {
    const { chart, user } = await renderCorrelate()
    await setData(chart, [row("app.switches", 0.001, 146, 100)])

    await user.click(screen.getByRole("button", { name: "Expand all" }))
    expect(chart.getAttribute("correlate.expanded")).toBe(true)
    await user.click(screen.getByRole("button", { name: "Collapse all" }))
    expect(chart.getAttribute("correlate.expanded")).toEqual({})
    expect(screen.getByRole("button", { name: "Expand all" })).toBeInTheDocument()
  })

  it("expands and collapses a single context from the keyboard", async () => {
    const user = userEvent.setup()
    const { chart } = await renderCorrelate()
    await setData(chart, [row("app.switches", 0.001, 146, 100)])
    const toggle = () => screen.getByRole("button", { name: "app.switches" })

    expect(toggle().tagName).toBe("BUTTON")
    expect(toggle()).toHaveAttribute("aria-expanded", "false")

    await user.tab()
    while (document.activeElement !== toggle() && document.activeElement !== document.body)
      await user.tab()
    expect(toggle()).toHaveFocus()

    await user.keyboard("{Enter}")
    await waitFor(() => expect(toggle()).toHaveAttribute("aria-expanded", "true"))

    await user.keyboard(" ")
    await waitFor(() => expect(toggle()).toHaveAttribute("aria-expanded", "false"))
  })

  it("says so when nothing correlates", async () => {
    const { chart } = await renderCorrelate()
    await setData(chart, [row("app.switches", 0.5, 146, 100)])

    expect(screen.getByText("No correlated metrics found.")).toBeInTheDocument()
  })

  it("reports a failed scan", async () => {
    const { chart } = await renderCorrelate()
    await act(async () => {
      chart.updateAttribute("correlate.loading", false)
      chart.updateAttribute("correlate.error", "boom")
    })

    expect(screen.getByText("The scan did not load: boom")).toBeInTheDocument()
  })

  it("shows placeholders while scanning", async () => {
    const { chart } = await renderCorrelate()
    await act(async () => {
      chart.updateAttribute("correlate.data", undefined)
      chart.updateAttribute("correlate.loading", true)
    })

    expect(document.querySelector('[aria-busy="true"]')).toBeInTheDocument()
  })

  describe("controls", () => {
    it.each([
      ["Method", "KS2", "correlate.method", "ks2", "Volume", "volume"],
      ["Data", "Anomaly rate", "correlate.dataType", "anomaly-bit", "Metrics", ""],
    ])(
      "switches %s between its two options",
      async (group, option, key, value, other, otherValue) => {
        const { chart, user } = await renderCorrelate()
        const radios = within(screen.getByRole("group", { name: group }))

        expect(radios.getByRole("button", { name: other })).toHaveAttribute("aria-pressed", "true")
        await user.click(radios.getByRole("button", { name: option }))

        expect(chart.getAttribute(key)).toBe(value)
        expect(radios.getByRole("button", { name: option })).toHaveAttribute("aria-pressed", "true")
        expect(radios.getByRole("button", { name: other })).toHaveAttribute("aria-pressed", "false")

        await user.click(radios.getByRole("button", { name: other }))
        expect(chart.getAttribute(key)).toBe(otherValue)
      }
    )

    it("picks the aggregation from a menu on its chip", async () => {
      const { chart, user } = await renderCorrelate()

      await user.click(screen.getByRole("button", { name: "Aggregation: Average" }))
      expect(screen.getByRole("menuitemradio", { name: "Average" })).toBeChecked()
      await user.click(screen.getByRole("menuitemradio", { name: "Median" }))

      expect(chart.getAttribute("correlate.aggregation")).toBe("median")
      expect(screen.getByRole("button", { name: "Aggregation: Median" })).toBeInTheDocument()
      expect(screen.queryByRole("menuitemradio")).not.toBeInTheDocument()
    })

    it("closes the aggregation menu on Escape", async () => {
      const { user } = await renderCorrelate()

      await user.click(screen.getByRole("button", { name: "Aggregation: Average" }))
      await user.keyboard("{Escape}")

      expect(screen.queryByRole("menuitemradio")).not.toBeInTheDocument()
    })

    it("reads the threshold on the top chip and edits it from a slider", async () => {
      const { chart, user } = await renderCorrelate()

      expect(screen.getByRole("button", { name: "Correlation above 99.0%" })).toBeInTheDocument()
      await user.click(screen.getByRole("button", { name: "Correlation above 99.0%" }))
      expect(screen.getByText("Metrics with a Correlation above 99.0%")).toBeInTheDocument()
      fireEvent.change(screen.getByRole("slider", { name: "Minimum Correlation" }), {
        target: { value: "75" },
      })

      expect(chart.getAttribute("correlate.threshold")).toBe(0.25)
      expect(screen.getByRole("button", { name: "Correlation above 75.0%" })).toBeInTheDocument()
    })

    it("keeps the threshold popup open while the results appear", async () => {
      const { chart, user } = await renderCorrelate()
      const dataKey = getCorrelationRequest(chart).key

      await user.click(screen.getByRole("button", { name: /^Correlation above/ }))
      await act(async () => {
        chart.updateAttribute("correlate.loading", false)
        chart.updateAttributes({
          "correlate.data": response([row("app.switches", 0.001, 30, 10)]),
          "correlate.dataKey": dataKey,
        })
      })

      expect(screen.getByTestId("drawer-correlate-summary")).toBeInTheDocument()
      expect(screen.getByRole("dialog", { name: "Minimum Correlation" })).toBeInTheDocument()
    })

    it("announces the threshold control as a dialog and the aggregation as a menu", async () => {
      const { user } = await renderCorrelate()
      const threshold = screen.getByRole("button", { name: /^Correlation above/ })
      const aggregation = screen.getByRole("button", { name: /^Aggregation:/ })

      expect(threshold).toHaveAttribute("aria-haspopup", "dialog")
      expect(aggregation).toHaveAttribute("aria-haspopup", "menu")

      await user.click(threshold)

      expect(threshold).toHaveAttribute("aria-expanded", "true")
      expect(screen.getByRole("dialog", { name: "Minimum Correlation" })).toContainElement(
        screen.getByRole("slider", { name: "Minimum Correlation" })
      )
    })

    it("reads a threshold under 1% without rounding it up", async () => {
      const { chart } = await renderCorrelate()
      act(() => chart.updateAttribute("correlate.threshold", 0.005))

      expect(screen.getByRole("button", { name: "Correlation above 99.5%" })).toBeInTheDocument()
    })

    it("no longer shows the labelled dropdowns", async () => {
      await renderCorrelate()

      expect(screen.queryByText("Method:")).not.toBeInTheDocument()
      expect(screen.queryByText("Aggregation:")).not.toBeInTheDocument()
      expect(screen.queryByText("Show top:")).not.toBeInTheDocument()
    })
  })

  describe("views", () => {
    const result = [
      dimensionRow("app.switches", "voluntary", 0.004, 146, 100),
      dimensionRow("app.switches", "involuntary", 0.009, 40, 100),
      dimensionRow("mem.faults", "minor", 0.002, 5, 0),
    ]

    it("starts grouped by context", async () => {
      const { chart } = await renderCorrelate()
      const view = within(screen.getByRole("group", { name: "View" }))

      expect(chart.getAttribute("correlate.view")).toBe("context")
      expect(view.getByRole("button", { name: "By context" })).toHaveAttribute(
        "aria-pressed",
        "true"
      )
      expect(view.getByRole("button", { name: "Ranked" })).toHaveAttribute("aria-pressed", "false")
    })

    it("keeps the chosen view in the chart", async () => {
      const { chart, user } = await renderCorrelate()
      const view = within(screen.getByRole("group", { name: "View" }))

      await user.click(view.getByRole("button", { name: "Ranked" }))
      expect(chart.getAttribute("correlate.view")).toBe("ranked")
      expect(view.getByRole("button", { name: "Ranked" })).toHaveAttribute("aria-pressed", "true")

      await user.click(view.getByRole("button", { name: "By context" }))
      expect(chart.getAttribute("correlate.view")).toBe("context")
    })

    it("summarises a collapsed context by its strongest change", async () => {
      const { chart } = await renderCorrelate()
      await setData(chart, result.slice(0, 2))

      expect(screen.getByTestId("drawer-correlate-context-change")).toHaveTextContent("−60.0%")
      expect(screen.queryByText(/best of/)).not.toBeInTheDocument()
      expect(screen.getByText("2 dimensions · 1 node")).toBeInTheDocument()
    })

    it("shows the best score of a context", async () => {
      const { chart } = await renderCorrelate()
      await setData(chart, result.slice(0, 2))

      expect(screen.getByText("99.6%")).toBeInTheDocument()
    })

    it("counts a context with no baseline as n/a", async () => {
      const { chart } = await renderCorrelate()
      await setData(chart, result.slice(2))

      expect(screen.getByTestId("drawer-correlate-context-change")).toHaveTextContent("n/a")
      expect(screen.getByText("1 dimension · 1 node")).toBeInTheDocument()
    })

    it("explains n/a on a context with no baseline", async () => {
      jest.useFakeTimers()
      const { chart } = await renderCorrelate()
      await setData(chart, [dimensionRow("mem.faults", "minor", 0.002, 5, 0)])

      await hoverTooltip(screen.getByText("n/a"))

      expect(await screen.findByText(/average was 0 in the period before/)).toBeInTheDocument()
    })

    it("starts the ranked list with the agent's best score", async () => {
      const { chart, user } = await renderCorrelate()
      await setData(chart, [
        dimensionRow("app.switches", "voluntary", 0.009, 146, 100),
        dimensionRow("mem.faults", "minor", 0.001, 40, 100),
      ])
      await user.click(screen.getByRole("button", { name: "Ranked" }))

      expect(screen.getByTestId("drawer-correlate-change")).toHaveTextContent("−60.0%")
      expect(screen.queryByTestId("drawer-correlate-context-change")).not.toBeInTheDocument()
    })

    it("offers Expand all only when grouped by context", async () => {
      const { chart, user } = await renderCorrelate()
      await setData(chart, result)

      expect(screen.getByRole("button", { name: "Expand all" })).toBeInTheDocument()
      await user.click(screen.getByRole("button", { name: "Ranked" }))
      expect(screen.queryByRole("button", { name: "Expand all" })).not.toBeInTheDocument()
    })

    it("counts the same dimensions in both views", async () => {
      const { chart, user } = await renderCorrelate()
      await setData(chart, result)
      await user.click(screen.getByRole("button", { name: "Ranked" }))

      expect(screen.getByTestId("drawer-correlate-summary")).toHaveTextContent(
        "3 dimensions across 2 contexts"
      )
    })
  })

  describe("keyboard", () => {
    it("keeps focus on the view toggle after switching views", async () => {
      const { chart, user } = await renderCorrelate()
      await setData(chart, [row("app.switches", 0.001, 146, 100), row("mem.faults", 0.002, 5, 3)])

      act(() => screen.getByRole("button", { name: "By context" }).focus())
      await user.tab()
      await user.keyboard("{Enter}")

      await waitFor(() => expect(chart.getAttribute("correlate.view")).toBe("ranked"))
      expect(screen.getByRole("button", { name: "Ranked" })).toHaveAttribute("aria-pressed", "true")
      expect(screen.getByRole("button", { name: "Ranked" })).toHaveFocus()

      await user.tab({ shift: true })
      await user.keyboard("{Enter}")

      await waitFor(() => expect(chart.getAttribute("correlate.view")).toBe("context"))
      expect(screen.getByRole("button", { name: "By context" })).toHaveFocus()
    })

    it("moves focus into the aggregation menu, between items and back on Escape", async () => {
      const { chart, user } = await renderCorrelate()
      await setData(chart, [row("app.switches", 0.001, 146, 100)])
      const trigger = screen.getByRole("button", { name: "Aggregation: Average" })

      act(() => trigger.focus())
      await user.keyboard("{Enter}")

      const average = await screen.findByRole("menuitemradio", { name: "Average" })
      await waitFor(() => expect(average).toHaveFocus())

      await user.keyboard("{ArrowDown}")
      expect(screen.getByRole("menuitemradio", { name: "Median" })).toHaveFocus()

      await user.keyboard("{Escape}")

      await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument())
      expect(trigger).toHaveFocus()
    })
  })
})

describe("Modern correlate minimum correlation slider", () => {
  const openSlider = async user => {
    await user.click(screen.getByRole("button", { name: /^Correlation above/ }))
    return screen.getByRole("slider", { name: "Minimum Correlation" })
  }

  it("shows the displayed minimum correlation, not the raw weight", async () => {
    const { user } = await renderCorrelate()
    const slider = await openSlider(user)

    expect(slider).toHaveValue("99")
    expect(slider).toHaveAttribute("min", "0")
    expect(slider).toHaveAttribute("max", "99.9")
    expect(slider).toHaveAttribute("step", "0.1")
    expect(slider).toHaveAttribute("aria-valuetext", "99.0%")
  })

  it("writes the displayed minimum with the chart's decimal separator", async () => {
    const { user } = await renderCorrelate({
      attributes: { locale: "de-DE", correlate: { threshold: 0.005 } },
    })
    const slider = await openSlider(user)

    expect(slider).toHaveAttribute("aria-valuetext", "99,5%")
    expect(screen.getByRole("button", { name: "Correlation above 99,5%" })).toBeInTheDocument()
  })

  it("can represent and restore a saved 99.5% minimum", async () => {
    const { chart, user } = await renderCorrelate()
    act(() => chart.updateAttribute("correlate.threshold", 0.005))
    const slider = await openSlider(user)

    expect(slider).toHaveValue("99.5")
    expect(slider).toHaveAttribute("aria-valuetext", "99.5%")

    fireEvent.change(slider, { target: { value: "80" } })
    fireEvent.change(slider, { target: { value: "99.5" } })

    expect(chart.getAttribute("correlate.threshold")).toBe(0.005)
  })

  it("raises the displayed minimum and lowers the saved weight when moved right", async () => {
    const { chart, user } = await renderCorrelate()
    act(() => chart.updateAttribute("correlate.threshold", 0.25))
    const slider = await openSlider(user)

    fireEvent.change(slider, { target: { value: "76" } })

    expect(chart.getAttribute("correlate.threshold")).toBe(0.24)
    expect(slider).toHaveValue("76")
    expect(slider).toHaveAttribute("aria-valuetext", "76.0%")
    expect(screen.getByRole("button", { name: "Correlation above 76.0%" })).toBeInTheDocument()
  })

  it("focuses the slider when the threshold control opens", async () => {
    const { user } = await renderCorrelate()
    const slider = await openSlider(user)

    await waitFor(() => expect(slider).toHaveFocus())
  })
})
