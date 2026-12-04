import { createRef } from "react"
import { makeTestChart, renderWithChart } from "@jest/testUtilities"
import makeDefaultSDK from "@/makeDefaultSDK"
import DrawerTable from "../table"
import { nameColumn, correlationColumn, changeColumn, sparklineColumn } from "./columns"
import { formatLatest } from "../../valueFormat"
import { loadLatest } from "./latest"
import { summarise } from "./summary"
import { rankedColumns } from "./rankedColumns"

const dimension = overrides => ({
  rowId: "dimension-row",
  kind: "dimension",
  dimension: "used",
  dimensionName: "used",
  context: "mem.faults",
  contextName: "Faults",
  nodeId: "node-1",
  nodeName: "Node 1",
  correlationWeight: 0.012,
  percentChange: 46,
  baselineAvg: 100,
  ...overrides,
})

const context = overrides => ({
  rowId: "context-row",
  kind: "context",
  context: "mem.faults",
  contextName: "Faults",
  count: 2,
  minWeight: 0.004,
  ...overrides,
})

const { chart } = makeTestChart({ attributes: { locale: "en-US" } })

const getRowId = item => item.rowId
const getRowCanExpand = row => row.original.kind === "context"

const renderTable = (tableChart, columns, data, props) => {
  const tableRef = createRef()
  const view = renderWithChart(
    <DrawerTable
      dataColumns={columns}
      data={data}
      getRowId={getRowId}
      getRowCanExpand={getRowCanExpand}
      tableRef={tableRef}
      {...props}
    />,
    { chart: tableChart }
  )

  return { ...view, getRows: () => tableRef.current.getRowModel().rows }
}

const exported = (column, item) => {
  const { getRows, unmount } = renderTable(chart, [column], [item])
  const [row] = getRows()
  const text = column.accessorFn?.(item) || column.renderString(row)
  unmount()
  return text
}

describe("correlate csv", () => {
  it("writes the metric with its node and context", () => {
    const column = nameColumn()

    expect(column.headerString()).toBe("Metric")
    expect(exported(column, dimension())).toBe("used (Node 1 • mem.faults)")
    expect(exported(column, context())).toBe("Faults")
  })

  it("writes the correlation as the displayed percent", () => {
    const column = correlationColumn(chart)

    expect(column.headerString()).toBe("Correlation")
    expect(exported(column, dimension())).toBe("98.8%")
    expect(exported(column, context())).toBe("99.6%")
  })

  it("writes the change with an ASCII sign and one decimal", () => {
    const column = changeColumn(chart)

    expect(column.headerString()).toBe("Change")
    expect(exported(column, dimension({ percentChange: 46 }))).toBe("+46.0%")
    expect(exported(column, dimension({ percentChange: -30 }))).toBe("-30.0%")
    expect(exported(column, dimension({ percentChange: 0 }))).toBe("0.0%")
  })

  it("writes n/a when the period before had no average", () => {
    expect(exported(changeColumn(chart), dimension({ baselineAvg: 0, percentChange: 0 }))).toBe(
      "n/a"
    )
  })

  it("writes the strongest change of a whole context, with its sign", () => {
    const children = [dimension({ percentChange: 46 }), dimension({ percentChange: -120 })]

    expect(exported(changeColumn(chart), context({ children }))).toBe("-120.0%")
    expect(
      exported(changeColumn(chart), context({ children: [dimension({ percentChange: 8 })] }))
    ).toBe("+8.0%")
  })

  it("writes n/a for a context where no child has a baseline", () => {
    expect(
      exported(changeColumn(chart), context({ children: [dimension({ baselineAvg: 0 })] }))
    ).toBe("n/a")
  })

  it("writes the same change for a context whose children are hidden by search", () => {
    const children = [dimension({ percentChange: 46 })]

    expect(
      exported(changeColumn(chart), {
        ...context({ children: undefined }),
        summary: summarise(context({ children })),
      })
    ).toBe("+46.0%")
  })

  it("sorts the numbers by their value", () => {
    const sort = (column, a, b) => {
      const { getRows, unmount } = renderTable(chart, [column], [a, { ...b, rowId: "other" }])
      const [rowA, rowB] = getRows()
      const result = column.sortingFn(rowA, rowB)
      unmount()
      return result
    }

    expect(sort(correlationColumn(chart), dimension({ correlationWeight: 0.5 }), dimension())).toBe(
      1
    )
    expect(sort(changeColumn(chart), dimension({ percentChange: 5 }), dimension())).toBe(-1)
    expect(sort(changeColumn(chart), context(), dimension())).toBe(-1)
    expect(
      sort(
        changeColumn(chart),
        context({ children: [dimension({ percentChange: 90 })] }),
        dimension()
      )
    ).toBe(1)
  })

  describe("matches the displayed cell", () => {
    const displayed = (column, item) => {
      const tableChart = makeDefaultSDK().makeChart({ attributes: { locale: "en-US" } })
      const { container, unmount } = renderTable(tableChart, [column], [item])
      const text = container.textContent
      unmount()
      return text.replace(/−/g, "-")
    }

    it("shows the correlation and change that are written", () => {
      const item = dimension({ correlationWeight: 0.01234, percentChange: 12.34 })

      expect(displayed(correlationColumn(chart), item)).toContain(
        exported(correlationColumn(chart), item)
      )
      expect(displayed(changeColumn(chart), item)).toContain(exported(changeColumn(chart), item))
    })

    it("shows the strongest change of a context as written", () => {
      const item = context({ children: [dimension({ percentChange: -45.67 })] })

      expect(displayed(changeColumn(chart), item)).toContain(exported(changeColumn(chart), item))
      expect(displayed(correlationColumn(chart), item)).toContain(
        exported(correlationColumn(chart), item)
      )
    })

    it("shows a typographic minus on screen while writing an ASCII one", () => {
      const { container } = renderTable(
        chart,
        [changeColumn(chart)],
        [dimension({ percentChange: -30 })]
      )

      expect(container.textContent).toContain("−30.0%")
    })

    it("labels the spread of a context's changes with the shown format", () => {
      const children = [
        dimension({ rowId: "a", percentChange: 12.345678 }),
        dimension({ rowId: "b", percentChange: -12.345678 }),
      ]
      const { getByRole } = renderTable(chart, [changeColumn(chart)], [context({ children })])

      expect(getByRole("img", { name: /changes from/ }).getAttribute("aria-label")).toBe(
        "2 changes from −12.3% to +12.3%"
      )
    })
  })

  describe("ranked view", () => {
    const columns = rankedColumns(chart, ["mem.faults"])
    const [name, correlation, change, latest] = columns

    it("writes one line per dimension with the same values as the grouped view", () => {
      expect(columns.map(column => column.headerString())).toEqual([
        "Metric",
        "Correlation",
        "Change",
        "Latest",
      ])
      expect(exported(name, dimension())).toBe("used (Node 1 • mem.faults)")
      expect(exported(correlation, dimension())).toBe("98.8%")
      expect(exported(change, dimension({ percentChange: -30 }))).toBe("-30.0%")
      expect(exported(change, dimension({ baselineAvg: 0 }))).toBe("n/a")
      expect(exported(latest, dimension())).toBe("-")
    })
  })

  describe("latest value", () => {
    it("is exported under its own name", () => {
      expect(sparklineColumn(new Map()).headerString()).toBe("Latest")
    })

    it("writes what was loaded for the row, a dash for a dimension without it", () => {
      const column = sparklineColumn(new Map([["dimension-row", "12.5 KiB/s"]]))

      expect(exported(column, dimension())).toBe("12.5 KiB/s")
      expect(exported(column, dimension({ rowId: "other" }))).toBe("-")
    })

    it("writes nothing for a context", () => {
      expect(exported(sparklineColumn(new Map()), context())).toBe("")
    })
  })
})

const makePayload = (labels, last) => ({
  view: { units: "KiB/s", dimensions: { units: labels.map(() => "KiB/s") } },
  result: {
    labels: ["time", ...labels],
    point: { value: 0, anomalyRate: 1 },
    data: [
      [1000, ...labels.map(() => [1, 0])],
      [1005, ...labels.map((label, index) => [last[index], 0])],
    ],
  },
})

const makeOwner = getChart => {
  const sdk = makeDefaultSDK()
  const owner = sdk.makeChart({
    getChart,
    attributes: {
      locale: "en-US",
      after: 100,
      agent: "agent",
      before: 200,
      context: "main-context",
      contextScope: ["main-context"],
      groupingMethod: "average",
      groupingTime: 5,
      host: "host",
      points: 300,
    },
  })
  sdk.appendChild(owner)

  return owner
}

const makeRows = (owner, siblings, extra = []) => {
  const group = context({ children: siblings })
  const { getRows } = renderTable(owner, [nameColumn()], [group, ...extra], {
    expanded: { [group.rowId]: true },
  })

  return getRows()
}

describe("correlate latest values", () => {
  it("formats the last point with its unit", async () => {
    const owner = makeOwner(async () => makePayload(["used"], [12.5]))

    expect(formatLatest(owner, { latest: 12.5, unit: "KiB/s" })).toBe("12.5 KiB/s")
    expect(formatLatest(owner, { latest: null, unit: "KiB/s" })).toBe("-")
    expect(formatLatest(owner, undefined)).toBe("-")
  })

  it("loads the last point of every dimension row in one request per context and node", async () => {
    const requests = []
    const owner = makeOwner(async (_, { attrs }) => {
      requests.push(attrs.selectedDimensions)
      return makePayload(attrs.selectedDimensions, [3, 7])
    })
    const siblings = [dimension(), dimension({ rowId: "second", dimension: "free" })]
    const latest = new Map()

    await loadLatest(owner, makeRows(owner, siblings), latest)

    expect(requests).toEqual([["free", "used"]])
    expect([...latest.keys()].sort()).toEqual(["dimension-row", "second"])
    expect(latest.get("dimension-row")).toMatch(/^7 /)
    expect(latest.get("second")).toMatch(/^3 /)
  })

  it("writes a dash for a row whose request failed", async () => {
    const owner = makeOwner(async () => {
      throw new Error("down")
    })
    const item = dimension()
    const latest = new Map()

    await loadLatest(owner, makeRows(owner, [item]), latest)

    expect(latest.get("dimension-row")).toBe("-")
  })
})
