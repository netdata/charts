import { act, screen, waitFor, within } from "@testing-library/react"
import "@testing-library/jest-dom"
import userEvent from "@testing-library/user-event"
import { makeTestChart, renderWithChart } from "@jest/testUtilities"
import { definitions } from "../explain"
import Compare from "./index"
import Overview from "../overview"
import { getCompareRequestKey } from "../../compare/dataFetcher"

const makeCompareChart = options => {
  const result = makeTestChart(options)
  result.chart.updateAttribute("compareKey", getCompareRequestKey(result.chart))
  return result
}

const renderKeyed = (ui, options) => renderWithChart(ui, { chart: makeCompareChart(options).chart })

const datedRange = (chart, after, before) => {
  const moment = seconds => {
    const date = new Date(seconds * 1000)
    return `${chart.formatDate(date)} ${chart.formatTime(date)}`
  }

  return `${moment(after)} – ${moment(before)}`
}

const period = (id, label, rows, rest) => ({
  id,
  label,
  after: 1645459425,
  before: 1645459485,
  payload: { data: rows, dimensions: ["cpu"] },
  error: null,
  ...rest,
})

const periods = [
  period(
    "selected",
    "Selected timeframe",
    [
      [1, 50],
      [2, 50],
    ],
    { isBase: true }
  ),
  period("24h", "24 hours before", [
    [1, 40],
    [2, 40],
  ]),
  period("7d", "7 days before", [
    [1, 75],
    [2, 75],
  ]),
  period("30d", "30 days before", [
    [1, 50],
    [2, 50],
  ]),
]

const slightlyHigher = [
  periods[0],
  period("24h", "24 hours before", [
    [1, 48.6],
    [2, 48.6],
  ]),
  period("7d", "7 days before", [
    [1, 52],
    [2, 52],
  ]),
]

const drillDownSettled = chart =>
  waitFor(() => expect(chart.getAttribute("drilldown.loading")).toBe(false))

const tooltipDelay = 1000

const hoverTooltip = async target => {
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
  await act(() => user.hover(target))
  act(() => jest.advanceTimersByTime(tooltipDelay))
}

const focusTooltip = target => {
  act(() => target.focus())
  act(() => jest.advanceTimersByTime(tooltipDelay))
}

const renderCompare = (attributes = {}) =>
  renderKeyed(<Compare />, {
    attributes: {
      designFlavour: "modern",
      locale: "en-US",
      comparePeriods: periods,
      compareLoading: false,
      compareError: null,
      customPeriods: [
        { id: "24h", label: "24 hours before", offsetSeconds: 86400 },
        { id: "7d", label: "7 days before", offsetSeconds: 604800 },
      ],
      drawer: { action: "compare", tab: "window", showAdvancedStats: false },
      ...attributes,
    },
  })

describe("Modern compare", () => {
  afterEach(() => jest.useRealTimers())

  it("lays every period out as a cell of the same grid", () => {
    renderCompare()

    const cells = screen.getAllByTestId("comparison-period")
    expect(cells).toHaveLength(4)
    cells.forEach(cell => expect(cell).not.toHaveStyle("border-style: solid"))
    expect(screen.getByTestId("comparison-grid")).toHaveStyle("display: grid; gap: 1px")
  })

  it("shows each earlier period's change as a signed pill", () => {
    renderCompare()

    const [base, lower, higher, level] = screen.getAllByTestId("comparison-period")
    const changes = cell =>
      [...cell.querySelectorAll('[data-testid="comparison-change"]')].map(node => node.textContent)

    expect(changes(base)).toEqual([])
    expect(changes(lower)).toEqual(["+25.0%", "+25.0%", "+25.0%"])
    expect(changes(higher)).toEqual(["−33.3%", "−33.3%", "−33.3%"])
    expect(changes(level)).toEqual(["0.0%", "0.0%", "0.0%"])
  })

  it("says n/a instead of a percent when the earlier period was zero", () => {
    renderCompare({
      comparePeriods: [
        periods[0],
        period("24h", "24 hours before", [
          [1, 0],
          [2, 0],
        ]),
      ],
    })

    const [, earlier] = screen.getAllByTestId("comparison-period")
    const changes = [...earlier.querySelectorAll('[data-testid="comparison-change"]')]

    expect(changes.map(node => node.textContent)).toEqual(["n/a", "n/a", "n/a"])
  })

  it("explains each change with the values it compares", async () => {
    jest.useFakeTimers()
    renderCompare()
    const [, earlier] = screen.getAllByTestId("comparison-period")

    await hoverTooltip(earlier.querySelector('[data-testid="comparison-change"]'))

    expect(await screen.findByText(/Now 50.* vs 40.* then/)).toBeVisible()
  })

  it("marks the window as the reference and explains the stat labels", async () => {
    jest.useFakeTimers()
    renderCompare()
    const [base] = screen.getAllByTestId("comparison-period")

    expect(base).toHaveTextContent("Window · reference")
    const [avg] = screen.getAllByText("Avg total")
    focusTooltip(avg.closest("[tabindex]"))

    expect(await screen.findByText(definitions.total)).toBeInTheDocument()
  })

  it("shows the same change in the overview and in the compare tab", async () => {
    const { chart } = renderKeyed(
      <>
        <Overview />
        <Compare />
      </>,
      {
        attributes: {
          designFlavour: "modern",
          locale: "en-US",
          comparePeriods: slightlyHigher,
          compareLoading: false,
          compareError: null,
          customPeriods: [],
          drawer: { action: "overview", tab: "window", showAdvancedStats: false },
        },
      }
    )

    const [, ...earlier] = screen.getAllByTestId("comparison-period")
    const compared = earlier.map(
      cell => cell.querySelectorAll('[data-testid="comparison-change"]')[1].textContent
    )
    const shown = [...screen.getByTestId("drawer-overview-change").querySelectorAll("*")]
      .filter(node => !node.children.length && /^[+−]?\d+\.\d%$/.test(node.textContent))
      .map(node => node.textContent)

    expect(compared[0]).toBe("+2.9%")
    expect(shown).toEqual(compared)
    await drillDownSettled(chart)
  })

  it("says in words what the overview change measures and which values it compares", async () => {
    const { chart } = renderKeyed(<Overview />, {
      attributes: {
        designFlavour: "modern",
        locale: "en-US",
        comparePeriods: periods,
        compareLoading: false,
        compareError: null,
        customPeriods: [],
        drawer: { action: "overview", tab: "window", showAdvancedStats: false },
      },
    })

    expect(screen.getByTestId("drawer-overview")).toHaveTextContent(
      "The total across dimensions averages 25.0% higher than 24 hours before."
    )
    expect(screen.getByTestId("drawer-overview-change")).toHaveTextContent("+25.0%")
    expect(screen.getByTestId("drawer-overview-change")).toHaveTextContent("50")
    expect(screen.getByTestId("drawer-overview-change")).toHaveTextContent("now")
    expect(screen.getByTestId("drawer-overview-change")).toHaveTextContent("40")
    expect(screen.getByTestId("drawer-overview-change")).toHaveTextContent("then")
    await drillDownSettled(chart)
  })

  it("says n/a in the overview when the earlier period was zero", async () => {
    const { chart } = renderKeyed(<Overview />, {
      attributes: {
        designFlavour: "modern",
        locale: "en-US",
        comparePeriods: [
          periods[0],
          period("24h", "24 hours before", [
            [1, 0],
            [2, 0],
          ]),
        ],
        compareLoading: false,
        compareError: null,
        customPeriods: [],
        drawer: { action: "overview", tab: "window", showAdvancedStats: false },
      },
    })

    expect(screen.getByTestId("drawer-overview-change")).toHaveTextContent("n/a")
    expect(screen.getByTestId("drawer-overview-change")).not.toHaveTextContent("0%")
    await drillDownSettled(chart)
  })

  it("adds a period from a chip", async () => {
    const { chart, user } = renderCompare()

    expect(screen.queryByText("Select a timeframe")).not.toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Add a period" }))
    await user.type(screen.getAllByRole("spinbutton")[0], "3")
    await user.click(screen.getByRole("button", { name: "Add" }))

    expect(chart.getAttribute("customPeriods")).toHaveLength(3)
    expect(chart.getAttribute("customPeriods")[2]).toMatchObject({ offsetSeconds: 259200 })
    expect(screen.getByRole("button", { name: "Add a period" })).toBeInTheDocument()
  })

  it("names every custom period input by its visible label", async () => {
    const { user } = renderCompare()

    await user.click(screen.getByRole("button", { name: "Add a period" }))
    await user.type(screen.getByRole("spinbutton", { name: "Days" }), "3")
    await user.type(screen.getByRole("spinbutton", { name: "Hours" }), "4")
    await user.type(screen.getByRole("textbox", { name: "Label" }), "last week")

    expect(screen.getByRole("spinbutton", { name: "Days" })).toHaveValue(3)
    expect(screen.getByRole("spinbutton", { name: "Hours" })).toHaveValue(4)
    expect(screen.getByRole("spinbutton", { name: "Days" })).toHaveAttribute("min", "0")
  })

  it("edits an earlier period from its chip and leaves the selected one fixed", async () => {
    const { chart, user } = renderCompare()
    const [base, earlier] = screen.getAllByTestId("comparison-period")

    expect(within(base).queryByRole("button", { name: "Edit" })).toBeNull()
    await user.click(within(earlier).getByRole("button", { name: "Edit" }))
    await user.clear(screen.getAllByRole("spinbutton")[0])
    await user.type(screen.getAllByRole("spinbutton")[0], "2")
    await user.click(screen.getByRole("button", { name: "Update" }))

    expect(chart.getAttribute("customPeriods")[0]).toMatchObject({
      id: "24h",
      offsetSeconds: 172800,
    })
  })

  it("says why a period has no numbers", () => {
    renderCompare({
      comparePeriods: [
        periods[0],
        { ...periods[1], payload: null, error: "Failed" },
        { ...periods[2], payload: null },
      ],
    })

    expect(screen.getByText("This period did not load.")).toBeInTheDocument()
    expect(screen.getByText("No data for this period.")).toBeInTheDocument()
  })

  it("adds the wider statistics on request", () => {
    renderCompare({ drawer: { action: "compare", tab: "window", showAdvancedStats: true } })

    expect(screen.getAllByText("Median")).toHaveLength(4)
    expect(screen.getAllByText("P95")).toHaveLength(4)
  })

  describe("period tooltip interval", () => {
    const base = 1645459425
    const rows = [
      [(base + 100) * 1000, 50],
      [(base + 200) * 1000, 50],
    ]
    const selectionPeriods = [
      period("selected", "Selected timeframe", rows, {
        isBase: true,
        after: base,
        before: base + 3600,
      }),
      period(
        "24h",
        "24 hours before",
        [
          [(base - 86400 + 100) * 1000, 40],
          [(base - 86400 + 200) * 1000, 40],
        ],
        { after: base - 86400, before: base + 3600 - 86400 }
      ),
    ]
    const customPeriods = [{ id: "24h", label: "24 hours before", offsetSeconds: 86400 }]

    const hoverTitle = async label => {
      jest.useFakeTimers()
      await hoverTooltip(screen.getByText(label, { exact: false }))
    }

    it("reports the selection shifted for each period", async () => {
      const { chart } = renderCompare({
        comparePeriods: selectionPeriods,
        customPeriods,
        overlays: { highlight: { range: [base + 50, base + 350] } },
        drawer: { action: "compare", tab: "selectedArea", showAdvancedStats: false },
      })

      expect(screen.getAllByTestId("comparison-period")[0]).toHaveTextContent(
        "Selection · reference"
      )
      await hoverTitle("24 hours before")

      expect(
        await screen.findByText(datedRange(chart, base - 86400 + 50, base - 86400 + 350))
      ).toBeVisible()
    })

    it("reports the window without a selection", async () => {
      const { chart } = renderCompare({ comparePeriods: selectionPeriods, customPeriods })

      await hoverTitle("24 hours before")

      expect(
        await screen.findByText(datedRange(chart, base - 86400, base + 3600 - 86400))
      ).toBeVisible()
    })
  })

  describe("volume units", () => {
    const rowsOf = value => [
      [1000, value],
      [2000, value],
    ]
    const payloadOf = value => ({
      data: rowsOf(value),
      dimensionIds: ["value"],
      viewUpdateEvery: 1,
    })
    const ratePeriods = [
      period("selected", "Selected timeframe", [], { isBase: true, payload: payloadOf(524288) }),
      period("24h", "24 hours before", [], { payload: payloadOf(419430) }),
    ]

    it("shows the same unit in the cell and in the change explanation", async () => {
      jest.useFakeTimers()
      const { chart } = makeCompareChart({
        attributes: {
          designFlavour: "modern",
          locale: "en-US",
          comparePeriods: ratePeriods,
          compareLoading: false,
          compareError: null,
          customPeriods: [{ id: "24h", label: "24 hours before", offsetSeconds: 86400 }],
          units: ["By/s"],
          desiredUnits: ["auto"],
          viewDimensions: {
            ids: ["value"],
            names: ["value"],
            units: ["By/s"],
            contexts: ["test.value"],
          },
          dimensionIds: ["value"],
          visibleDimensionIds: ["value"],
          drawer: { action: "compare", tab: "window", showAdvancedStats: true },
        },
      })
      chart.updateDimensions()
      renderWithChart(<Compare />, { chart })

      const [, earlier] = screen.getAllByTestId("comparison-period")
      const row = within(earlier).getByText("Volume").closest("[tabindex]").parentElement
      const cellUnit = within(row).getByTestId("comparison-stat-unit").textContent
      expect(cellUnit).not.toMatch(/\/s$/)

      await hoverTooltip(row.querySelector('[data-testid="comparison-change"]'))

      const explanation = await screen.findByText(/Now .* vs .* then\./)
      const [, thenUnit] = explanation.textContent.match(/vs [\d.,]+ (\S+) then/)
      expect(thenUnit).toBe(cellUnit)
    })
  })
  describe("mixed units", () => {
    const payloadOf = (percent, rate) => ({
      data: [
        [1000, percent, rate],
        [2000, percent, rate],
      ],
      dimensionIds: ["pct", "rate"],
      viewUpdateEvery: 1,
    })
    const mixedPeriods = [
      period("selected", "Selected timeframe", [], {
        isBase: true,
        payload: payloadOf(50, 524288),
      }),
      period("24h", "24 hours before", [], { payload: payloadOf(40, 419430) }),
    ]

    const renderMixed = visibleDimensionIds => {
      const { chart } = makeCompareChart({
        attributes: {
          designFlavour: "modern",
          locale: "en-US",
          comparePeriods: mixedPeriods,
          compareLoading: false,
          compareError: null,
          customPeriods: [{ id: "24h", label: "24 hours before", offsetSeconds: 86400 }],
          units: ["%", "By/s"],
          desiredUnits: ["auto", "auto"],
          viewDimensions: {
            ids: ["pct", "rate"],
            names: ["pct", "rate"],
            units: ["%", "By/s"],
            contexts: ["test.pct", "test.rate"],
          },
          dimensionIds: ["pct", "rate"],
          selectedLegendDimensions: visibleDimensionIds,
          drawer: { action: "compare", tab: "window", showAdvancedStats: true },
        },
      })
      chart.updateDimensions()
      renderWithChart(<Compare />, { chart })
      return chart
    }

    it("formats with the unit of the only compared dimension", () => {
      renderMixed(["rate"])

      const [base] = screen.getAllByTestId("comparison-period")
      const units = within(base)
        .getAllByTestId("comparison-stat-unit")
        .map(node => node.textContent)

      expect(units.length).toBeGreaterThan(0)
      expect(units.join(" ")).not.toContain("%")
      expect(units[0]).toMatch(/B/)
    })

    it("uses the selected dimension's unit in the overview readings and the copied text", async () => {
      const chart = renderMixed(["rate"])
      renderWithChart(<Overview />, { chart })

      const change = await screen.findByTestId("drawer-overview-change")
      expect(change).toHaveTextContent(/B\/s now/)
      expect(change).not.toHaveTextContent("% now")
      expect(change).not.toHaveTextContent("% then")

      await userEvent.click(screen.getAllByRole("button", { name: "Copy comparison" })[0])
      const copied = await navigator.clipboard.readText()
      expect(copied).toMatch(/B\/s|B,/)
      expect(copied.split("\n")[1]).not.toContain("%")
    })

    it("tells overview to select dimensions with a common unit instead of reporting no history", async () => {
      const chart = renderMixed(["pct", "rate"])
      renderWithChart(<Overview />, { chart })

      const change = await screen.findByTestId("drawer-overview-change")
      expect(change).toHaveTextContent("Select dimensions with the same unit to compare.")
      expect(change).not.toHaveTextContent("No earlier data")
    })

    it("explains in the compare tab why there are no totals", () => {
      renderMixed(["pct", "rate"])

      expect(
        screen.getByText("Select dimensions with the same unit to compare.")
      ).toBeInTheDocument()
    })

    it("does not explain mixed units when one unit is compared", () => {
      renderMixed(["rate"])

      expect(
        screen.queryByText("Select dimensions with the same unit to compare.")
      ).not.toBeInTheDocument()
    })

    it("shows no totals and no volume when the compared dimensions differ in unit", () => {
      renderMixed(["pct", "rate"])

      const [base, earlier] = screen.getAllByTestId("comparison-period")

      expect(within(base).queryAllByTestId("comparison-stat-unit")).toHaveLength(0)
      expect(within(base).queryByText("Volume")).not.toBeInTheDocument()
      const cells = within(base).getAllByTestId("comparison-stat-value")
      expect(cells.length).toBeGreaterThanOrEqual(3)
      cells.forEach(cell => expect(cell.textContent).toBe(""))
      expect(within(earlier).queryAllByTestId("comparison-change")).toHaveLength(0)
    })
  })

  describe("overview change when earlier periods fail", () => {
    const failed = [
      periods[0],
      period("24h", "24 hours before", [], { payload: null, error: "boom" }),
    ]

    const renderOverview = attributes =>
      renderKeyed(<Overview />, {
        attributes: {
          designFlavour: "modern",
          locale: "en-US",
          compareLoading: false,
          comparePeriods: failed,
          compareError: null,
          drawer: { action: "overview", tab: "window" },
          ...attributes,
        },
      })

    it("says the earlier periods could not load when a period failed", async () => {
      renderOverview()

      const change = await screen.findByTestId("drawer-overview-change")
      expect(change).toHaveTextContent("Couldn't load earlier periods.")
      expect(change).not.toHaveTextContent("No earlier data")
    })

    it("says the earlier periods could not load when the whole fetch failed", async () => {
      renderOverview({ comparePeriods: [], compareError: "Network connection failed" })

      const change = await screen.findByTestId("drawer-overview-change")
      expect(change).toHaveTextContent("Couldn't load earlier periods.")
      expect(change).not.toHaveTextContent("No earlier data")
    })

    it("still says there is no earlier data when nothing failed", async () => {
      renderOverview({ comparePeriods: [periods[0]] })

      const change = await screen.findByTestId("drawer-overview-change")
      expect(change).toHaveTextContent("No earlier data to compare this window with.")
    })
  })
})
