import { act, fireEvent, screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import { makeTestChart, renderWithChart } from "@jest/testUtilities"
import { transformWeightsData } from "@/components/drawer/drillDown/dataTransformer"
import {
  labelColumn,
  contributionColumn,
  anomalyRateColumn,
  minColumn,
  avgColumn,
  maxColumn,
} from "./columns"

const makeChart = async () => {
  const { chart } = makeTestChart({
    attributes: {
      designFlavour: "modern",
      locale: "en-US",
      units: ["By"],
      desiredUnits: ["auto"],
      viewDimensions: { ids: ["user"], names: ["user"], units: ["By"], contexts: ["test.bytes"] },
      dimensionIds: ["user"],
      visibleDimensionIds: ["user"],
    },
  })
  return chart
}

const original = {
  id: "user",
  label: "user",
  share: 33.3333,
  anomalyRate: 12.3456,
  unit: "By",
  unitDimensionId: "user",
  groupedBy: { dimension: "user" },
  timeframe: { min: 1, avg: 2048, max: 4096 },
}

const exported = (column, item) =>
  column.accessorFn?.(item) || column.renderString({ original: item })

describe("drill down csv", () => {
  it("writes the displayed name", () => {
    const column = labelColumn(["dimension"])

    expect(column.headerString()).toBe("Name")
    expect(exported({ ...column, accessorFn: item => item[column.accessorKey] }, original)).toBe(
      "user"
    )
  })

  it("writes the share as a plain number", async () => {
    const column = contributionColumn(await makeChart())

    expect(column.headerString()).toBe("Share (%)")
    expect(exported(column, original)).toBe("33.33")
    expect(exported(column, { ...original, share: 0 })).toBe("0")
  })

  it("writes a dash for a share of siblings whose units differ", async () => {
    const column = contributionColumn(await makeChart())

    expect(exported(column, { ...original, share: null, mixedUnitSiblings: true })).toBe("-")
  })

  it("writes the anomaly rate with one decimal", async () => {
    const column = anomalyRateColumn(await makeChart())

    expect(column.headerString()).toBe("Anomaly (%)")
    expect(exported(column, original)).toBe("12.3")
    expect(exported(column, { ...original, anomalyRate: 0.954 })).toBe("1.0")
    expect(exported(column, { ...original, anomalyRate: 0 })).toBe("0.0")
  })

  it("writes min, average and max scaled with their unit", async () => {
    const chart = await makeChart()

    expect(minColumn(chart).headerString()).toBe("Min")
    expect(avgColumn(chart).headerString()).toBe("Avg")
    expect(maxColumn(chart).headerString()).toBe("Max")
    expect(exported(minColumn(chart), original)).toBe("1 B")
    expect(exported(avgColumn(chart), original)).toBe("2 KiB")
    expect(exported(maxColumn(chart), original)).toBe("4 KiB")
  })

  it("writes a dash for a statistic the group does not have", async () => {
    const chart = await makeChart()

    expect(exported(avgColumn(chart), { ...original, timeframe: { avg: null } })).toBe("-")
    expect(exported(minColumn(chart), { ...original, timeframe: undefined })).toBe("-")
  })

  it("writes a dash for an absolute statistic underivable across zero", async () => {
    const chart = await makeChart()
    const swing = {
      ...original,
      timeframe: { min: null, avg: null, max: 8, sum: null, crossesZero: true },
    }

    expect(exported(minColumn(chart), swing)).toBe("-")
    expect(exported(avgColumn(chart), swing)).toBe("-")
    expect(exported(maxColumn(chart), swing)).toBe("8 B")
  })

  it("writes zero as a value, not a dash", async () => {
    const chart = await makeChart()

    expect(exported(minColumn(chart), { ...original, timeframe: { min: 0 } })).toBe("0 B")
  })

  it("writes a group's total average and a dash for its minimum and maximum", async () => {
    const chart = await makeChart()
    const group = { ...original, isGroupNode: true, timeframe: { min: null, avg: 2048, max: null } }

    expect(exported(minColumn(chart), group)).toBe("-")
    expect(exported(avgColumn(chart), group)).toBe("2 KiB")
    expect(exported(maxColumn(chart), group)).toBe("-")
  })

  describe("a leaf on a chart split by node", () => {
    const nodeChart = () => {
      const units = ["MiB/s", "ms"]
      const ids = ["value,node-a", "value,node-b"]
      const { chart } = makeTestChart({
        attributes: {
          locale: "en-US",
          units,
          desiredUnits: units.map(() => "auto"),
          viewDimensions: { grouped: ["dimension", "node"], ids, names: ids, units },
          dimensionIds: ids,
        },
      })
      chart.updateDimensions()
      return chart
    }

    const leafOf = (chart, groupBy, id) =>
      transformWeightsData(
        {
          result: [
            {
              id,
              nm: id,
              v: [
                [1, 1, 1, 1, 1],
                [1, 2, 3, 4, 100, 0],
              ],
            },
          ],
        },
        groupBy,
        chart
      )[0]

    it("writes the node's own unit", () => {
      const chart = nodeChart()

      expect(exported(avgColumn(chart), leafOf(chart, ["node"], "node-b"))).toBe("2 ms")
    })

    it("writes the unit the row carries without resolving it from the chart again", () => {
      const chart = nodeChart()
      const row = {
        ...leafOf(chart, ["instance"], "sda"),
        unit: "ms",
        unitDimensionId: "value,node-b",
      }

      expect(exported(avgColumn(chart), row)).toBe("2 ms")
    })

    it("writes just the number when the leaf cannot be matched to a unit", () => {
      const chart = nodeChart()

      expect(exported(avgColumn(chart), leafOf(chart, ["instance"], "sda"))).toBe("2")
    })
  })

  it("sorts the numbers by their value", async () => {
    const chart = await makeChart()
    const sort = (column, a, b) => column.sortingFn({ original: a }, { original: b })

    expect(sort(contributionColumn(chart), { share: 5 }, { share: 20 })).toBeLessThan(0)
    expect(sort(anomalyRateColumn(chart), { anomalyRate: 9 }, { anomalyRate: 2 })).toBeGreaterThan(
      0
    )
    expect(
      sort(avgColumn(chart), { timeframe: { avg: 100 } }, { timeframe: { avg: 1000 } })
    ).toBeLessThan(0)
    expect(sort(avgColumn(chart), { timeframe: { avg: 1 } }, { timeframe: { avg: 1 } })).toBe(0)
  })

  describe("matches the displayed cell", () => {
    const displayed = (chart, column, item) => {
      const Cell = column.cell
      const { container, unmount } = renderWithChart(<Cell row={{ original: item, depth: 0 }} />, {
        chart,
      })
      const text = container.textContent.replace(/\s+/g, "")
      unmount()
      return text
    }

    const cases = [
      ["share", contributionColumn, { share: 33.3333 }],
      ["share of zero", contributionColumn, { share: 0 }],
      ["anomaly rate", anomalyRateColumn, { anomalyRate: 12.3456 }],
      ["anomaly rate under one", anomalyRateColumn, { anomalyRate: 0.954 }],
      ["anomaly rate of zero", anomalyRateColumn, { anomalyRate: 0 }],
    ]

    it.each(cases)("writes the %s as shown", async (_, makeColumn, overrides) => {
      const chart = await makeChart()
      const item = { ...original, ...overrides }
      const column = makeColumn(chart)

      expect(displayed(chart, column, item)).toBe(`${exported(column, item)}%`)
    })

    it.each([
      ["min", minColumn],
      ["avg", avgColumn],
      ["max", maxColumn],
    ])("writes the %s as shown", async (_, makeColumn) => {
      const chart = await makeChart()
      const column = makeColumn(chart)

      expect(displayed(chart, column, original)).toBe(
        exported(column, original).replace(/\s+/g, "")
      )
    })
  })

  describe("a statistic underivable across zero", () => {
    const swing = {
      ...original,
      timeframe: { min: null, avg: null, max: 8, sum: null, crossesZero: true },
    }

    it.each([
      ["min", minColumn],
      ["avg", avgColumn],
    ])("explains the %s dash on hover", async (_, makeColumn) => {
      const chart = await makeChart()
      const Cell = makeColumn(chart).cell
      renderWithChart(<Cell row={{ original: swing, depth: 0 }} />, { chart })

      await act(async () => fireEvent.mouseEnter(screen.getByText("-")))

      expect(await screen.findByText(/values cross zero/)).toBeInTheDocument()
    })

    it("explains a group's dash for the average too", async () => {
      const chart = await makeChart()
      const Cell = avgColumn(chart).cell
      const group = { ...swing, isGroupNode: true }
      renderWithChart(<Cell row={{ original: group, depth: 0 }} />, { chart })

      await act(async () => fireEvent.mouseEnter(screen.getByText("-")))

      expect(await screen.findByText(/values cross zero/)).toBeInTheDocument()
    })
  })

  describe("name cell layout", () => {
    const renderName = async canExpand => {
      const chart = await makeChart()
      const Cell = labelColumn(["node", "dimension"]).cell
      const row = {
        original: original,
        depth: 0,
        getValue: () => "user",
        getCanExpand: () => canExpand,
        getIsExpanded: () => false,
      }
      renderWithChart(<Cell row={row} getValue={row.getValue} />, { chart })
    }

    it("pins the expand button to the end and lets the name take the rest", async () => {
      await renderName(true)

      const button = screen.getByRole("button", { expanded: false })

      expect(button.parentElement).toHaveStyle({ justifyContent: "space-between" })
      expect(button.previousElementSibling).toHaveStyle({ flex: "1 1 0" })
    })

    it("keeps the name layout without an expand button", async () => {
      await renderName(false)

      expect(screen.queryByRole("button")).toBeNull()
      expect(screen.getByText("user").closest("div")).toHaveStyle({ flex: "1 1 0" })
    })
  })
})
