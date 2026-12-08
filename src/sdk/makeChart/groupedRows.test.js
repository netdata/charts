import { act } from "@testing-library/react"
import { makeTestChart, renderHookWithChart } from "@jest/testUtilities"
import useTableMatrix from "@/components/table/useTableMatrix"

const setup = (series, { single = false } = {}) => {
  const grouped = [
    "dimension",
    "label:interface",
    "label:if_type",
    ...(!single ? ["node"] : []),
    "context",
  ]
  const ids = series.map(([port, , node = "mg-a", ctx = "traffic", type = "ethernet"]) =>
    ["in", port, type, ...(!single ? [node] : []), ctx].join(",")
  )
  const viewDimensions = {
    ids,
    names: ids,
    grouped,
    priorities: ids.map(() => 0),
    units: ["bits/s"],
    labels: {
      interface: series.map(([port]) => [port]),
      if_alias: series.map(([, alias]) => [alias]),
      if_type: series.map(([, , , , type = "ethernet"]) => [type]),
    },
  }
  const { chart } = makeTestChart({
    attributes: {
      chartLibrary: "table",
      tableColumns: ["context", "dimension"],
      groupByLabelDisplay: { interface: ["if_alias"] },
      nodes: {
        "nd-a": { mg: "mg-a", nd: "nd-a" },
        ...(!single && { "nd-b": { mg: "mg-b", nd: "nd-b" } }),
      },
      viewDimensions,
    },
  })
  chart.updateDimensions()
  return { chart, ids, viewDimensions }
}

it("qualifies duplicate port aliases only on the affected switch", () => {
  const { chart, ids } = setup([
    ["Gi1", "Uplink"],
    ["Gi2", "Uplink"],
    ["Gi1", "Uplink", "mg-b"],
    ["Gi3", "[none]"],
    ["Gi4", "Gi3"],
  ])
  expect(ids.map(id => chart.getDimensionName(id, 1))).toEqual([
    "Uplink (Gi1)",
    "Uplink (Gi2)",
    "Uplink",
    "Gi3",
    "Gi3 (Gi4)",
  ])
})

it("reserves natural labels when a qualified alias matches another port's name", () => {
  const { chart, ids } = setup(
    [
      ["Gi1", "Uplink"],
      ["Gi2", "Uplink"],
      ["Gi3", "Uplink (Gi1)"],
      ["Uplink (Gi2)", "[unset]"],
    ],
    { single: true }
  )
  const names = ids.map(id => chart.getDimensionName(id, 1))
  expect(names[2]).toBe("Uplink (Gi1)")
  expect(names[3]).toBe("Uplink (Gi2)")
  expect(new Set(names).size).toBe(4)
})

it("keeps all metrics for a port under its resolved name while separating devices", () => {
  const { chart, ids } = setup([
    ["Gi1", "[unset]", "mg-a", "traffic", "[unset]"],
    ["Gi1", "WAN, East | 1", "mg-a", "errors"],
    ["Gi1", "WAN, East | 1", "mg-b", "traffic"],
  ])
  const [rows, columns] = chart.getTableMatrix()
  expect(
    Object.entries(rows)
      .map(([key, series]) => [JSON.parse(key), series.sort()])
      .sort()
  ).toEqual([
    [["mg-a", "WAN, East | 1"], [ids[0], ids[1]].sort()],
    [["mg-b", "WAN, East | 1"], [ids[2]]],
  ])
  expect(chart.getDimensionName(ids[0], 1)).toBe("WAN, East | 1")
  expect(columns.errors.in).toEqual([ids[1]])
})

it("uses the clicked context, cloud node ID and original port labels even with commas", () => {
  const { chart, ids } = setup([
    ["Gi,1", "WAN, East", "mg-b", "errors"],
    ["[unset]", "unknown"],
  ])
  expect(chart.getTableCellTarget(ids[0])).toEqual({
    context: "errors",
    nodeId: "nd-b",
    labels: { interface: "Gi,1" },
  })
  expect(chart.getTableCellTarget(ids[1])).toBeNull()
  expect(chart.getTableCellTarget("OTHERS")).toBeNull()
})

it("targets a whole row by node and original labels without a context", () => {
  const { chart, ids } = setup([
    ["Gi,1", "WAN, East", "mg-b", "errors"],
    ["[unset]", "unknown"],
  ])
  expect(chart.getTableRowTarget(ids[0])).toEqual({
    nodeId: "nd-b",
    labels: { interface: "Gi,1" },
  })
  expect(chart.getTableRowTarget(ids[1])).toBeNull()
  expect(chart.getTableRowTarget("OTHERS")).toBeNull()
})

it("resolves the sole node for device-scoped series and rejects ambiguous or unknown nodes", () => {
  const { chart, ids } = setup([["Gi1", "Uplink"]], { single: true })
  expect(chart.getTableCellTarget(ids[0]).nodeId).toBe("nd-a")
  chart.setAttribute("nodes", { a: { nd: "a" }, b: { nd: "b" } })
  expect(chart.getTableCellTarget(ids[0])).toBeNull()
  const unknown = setup([["Gi1", "Uplink", "unknown-node"]])
  expect(unknown.chart.getTableCellTarget(unknown.ids[0])).toBeNull()
})

it("finds rows by raw or displayed name and updates when only the alias changes", () => {
  const { chart, ids, viewDimensions } = setup([["Gi1", "WAN"]])
  const { result } = renderHookWithChart(useTableMatrix, { chart })
  act(() => chart.updateAttribute("searchQuery", "WAN"))
  expect(result.current.data.map(row => row.ids)).toEqual([ids])
  act(() =>
    chart.updateAttribute("viewDimensions", {
      ...viewDimensions,
      labels: { ...viewDimensions.labels, if_alias: [["Backup"]] },
    })
  )
  expect(result.current.data).toHaveLength(0)
  act(() => chart.updateAttribute("searchQuery", "Gi1"))
  expect(result.current.data.map(row => row.ids)).toEqual([ids])
  expect(chart.getDimensionName(ids[0], 1)).toBe("Backup")
})

it("searches the visible alias text even when it contains quotation marks", () => {
  const { chart, ids } = setup([["Gi1", 'WAN "North"']])
  chart.setAttribute("searchQuery", 'WAN "North"')
  const { result } = renderHookWithChart(useTableMatrix, { chart })
  expect(result.current.data.map(row => row.ids)).toEqual([ids])
})
