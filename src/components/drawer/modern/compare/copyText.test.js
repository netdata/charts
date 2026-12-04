import { fireEvent, screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import { makeTestChart, renderWithChart } from "@jest/testUtilities"
import Compare from "./index"
import { getCompareText } from "./copyText"
import { getCompareRequestKey } from "../../compare/dataFetcher"

const makeCompareChart = options => {
  const result = makeTestChart(options)
  result.chart.updateAttribute("compareKey", getCompareRequestKey(result.chart))
  return result
}

const renderKeyed = (ui, options) => renderWithChart(ui, { chart: makeCompareChart(options).chart })

const stats = (min, avg, max) => ({ min, avg, max })

const makeChart = () =>
  makeCompareChart({
    attributes: { designFlavour: "modern", locale: "en-US", units: ["By"], desiredUnits: ["auto"] },
  }).chart

const periods = [
  { id: "selected", label: "Selected timeframe", isBase: true, stats: stats(1024, 2048, 4096) },
  { id: "24h", label: "24 hours before", stats: stats(512, 1024, 2048) },
  { id: "7d", label: "7 days before", stats: stats(0, 4096, 8192) },
  { id: "30d", label: "30 days before", stats: stats(1, 0, 3) },
  { id: "gone", label: "60 days before, with a comma", stats: null },
]

describe("compare copy text", () => {
  it("writes one comma separated row per period under its header", () => {
    const lines = getCompareText(makeChart(), periods).split("\n")

    expect(lines[0]).toBe("Period,Min total,Avg total,Max total,Change in Avg total")
    expect(lines).toHaveLength(periods.length + 1)
  })

  it("marks the reference period and writes its values with their unit", () => {
    const [, base] = getCompareText(makeChart(), periods).split("\n")

    expect(base).toBe("Selected timeframe (reference),1 KiB,2 KiB,4 KiB,")
  })

  it("writes the change of the average against the reference with its sign", () => {
    const lines = getCompareText(makeChart(), periods).split("\n")

    expect(lines[2]).toBe("24 hours before,512 B,1 KiB,2 KiB,+100.0%")
    expect(lines[3]).toBe("7 days before,0 B,4 KiB,8 KiB,-50.0%")
  })

  it("says n/a when the earlier average was zero", () => {
    expect(getCompareText(makeChart(), periods).split("\n")[4]).toBe(
      "30 days before,1 B,0 B,3 B,n/a"
    )
  })

  it("leaves the totals empty when they have no value", () => {
    const blank = [
      { id: "selected", label: "Window", isBase: true, stats: { points: 2, dimensions: 2 } },
      { id: "24h", label: "24 hours before", stats: { points: 2, dimensions: 2 } },
    ]

    expect(getCompareText(makeChart(), blank).split("\n")[1]).toBe("Window (reference),,,,")
  })

  it("leaves the numbers of a period without data empty and quotes a comma in its name", () => {
    expect(getCompareText(makeChart(), periods).split("\n")[5]).toBe(
      '"60 days before, with a comma",,,,'
    )
  })
})

const payload = rows => ({ data: rows, dimensions: ["cpu"] })

const comparePeriods = [
  {
    id: "selected",
    label: "Selected timeframe",
    isBase: true,
    after: 1645459425,
    before: 1645459485,
    payload: payload([[1, 50]]),
    error: null,
  },
  {
    id: "24h",
    label: "24 hours before",
    after: 1645373025,
    before: 1645373085,
    payload: payload([[1, 40]]),
    error: null,
  },
]

const renderCompare = () =>
  renderKeyed(<Compare />, {
    attributes: {
      designFlavour: "modern",
      locale: "en-US",
      comparePeriods,
      compareLoading: false,
      compareError: null,
      customPeriods: [{ id: "24h", label: "24 hours before", offsetSeconds: 86400 }],
      drawer: { action: "compare", tab: "window", showAdvancedStats: false },
    },
  })

describe("compare copy chip", () => {
  const originalClipboard = navigator.clipboard

  afterEach(() => {
    Object.defineProperty(navigator, "clipboard", { value: originalClipboard, configurable: true })
  })

  it("copies the summary and says so", async () => {
    renderCompare()

    fireEvent.click(screen.getByRole("button", { name: "Copy comparison" }))

    expect(await screen.findByText("Copied!", { selector: "[role=status]" })).toBeInTheDocument()
    const copied = await navigator.clipboard.readText()
    expect(copied.split("\n")[0]).toBe("Period,Min total,Avg total,Max total,Change in Avg total")
    expect(copied).toContain("Window (reference)")
  })

  it("says so when the browser refuses", async () => {
    renderCompare()
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async () => {
          throw new Error("denied")
        },
      },
      configurable: true,
    })

    fireEvent.click(screen.getByRole("button", { name: "Copy comparison" }))

    expect(
      await screen.findByText("Failed to copy!", { selector: "[role=status]" })
    ).toBeInTheDocument()
  })
})
