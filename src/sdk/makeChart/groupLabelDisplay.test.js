import { act } from "@testing-library/react"
import { makeTestChart, renderHookWithChart } from "@jest/testUtilities"
import useFilteredDimensionIds from "@/components/drawer/dimensions/useFilteredDimensionIds"

const setup = ({ aliases, groupByLabelDisplay = { interface: ["if_alias"] } }) => {
  const ids = ["ae3.0", "et-1/0/0"]
  const { chart } = makeTestChart({
    attributes: {
      groupByLabelDisplay,
      viewDimensions: {
        ids,
        names: ids,
        grouped: ["label:interface"],
        labels: { if_alias: aliases },
        priorities: ids.map(() => 0),
        units: ["bits/s"],
      },
    },
  })
  chart.updateDimensions()
  return chart
}

describe("grouped label display", () => {
  it("shows the alias and falls back to the interface name when the alias is empty", () => {
    const chart = setup({ aliases: [["[none]"], ["Uplink to core"]] })

    expect(chart.getDimensionName("ae3.0", 0)).toBe("ae3.0")
    expect(chart.getDimensionName("et-1/0/0", 0)).toBe("Uplink to core")
  })

  it("falls back to the interface name when the alias is unset", () => {
    const chart = setup({ aliases: [["[unset]"], [""]] })

    expect(chart.getDimensionName("ae3.0", 0)).toBe("ae3.0")
    expect(chart.getDimensionName("et-1/0/0", 0)).toBe("et-1/0/0")
  })

  it("keeps the raw name for filtering and search", () => {
    const chart = setup({ aliases: [["Uplink"], ["Core"]] })

    expect(chart.getRawDimensionName("ae3.0", 0)).toBe("ae3.0")
  })

  it("shows the group value when no display label is configured", () => {
    const chart = setup({ aliases: [["Uplink"], ["Core"]], groupByLabelDisplay: {} })

    expect(chart.getDimensionName("ae3.0", 0)).toBe("ae3.0")
  })

  it("uses the same qualified names for full series and parts without changing raw selectors", () => {
    const ids = ["in,a,node1", "out,a,node1", "in,b,node1", "in,a,node2", "in,c,d,node2", "OTHERS"]
    const names = ids.map(id => id.replace("node1", "east").replace("node2", "west"))
    const { chart } = makeTestChart({
      attributes: {
        groupByLabelDisplay: { port: ["alias", "description"] },
        nodesById: { node1: { name: "Edge, East" } },
        viewDimensions: {
          ids,
          names,
          grouped: ["dimension", "label:port", "node"],
          labels: {
            port: [["a"], ["a"], ["b"], ["a"], ["c,d"]],
            alias: [["WAN"], ["WAN"], ["WAN"], ["WAN"], ["[unset]"]],
            description: [["ignored"], [], [], [], ["LAN, West"]],
          },
        },
      },
    })
    chart.updateDimensions()
    expect(ids.map(id => chart.getDimensionName(id))).toEqual([
      "in,WAN (a),Edge, East",
      "out,WAN (a),Edge, East",
      "in,WAN (b),Edge, East",
      "in,WAN,west",
      "in,LAN, West,west",
      "OTHERS",
    ])
    expect(chart.getDimensionName(ids[4], 1)).toBe("LAN, West")
    expect(ids.map(id => chart.getRawDimensionName(id))).toEqual(names)
    chart.updateAttribute("selectedLegendDimensions", [names[1]])
    expect(chart.getVisibleDimensionIds()).toEqual([ids[1]])
  })

  it("keeps the workload and node alias when the reported hostname contains a comma", () => {
    const id = "a,mg1"
    const { chart } = makeTestChart({
      attributes: {
        groupByLabelDisplay: { workload: ["service"] },
        nodes: { node1: { mg: "mg1", nm: "Edge, East" } },
        viewDimensions: {
          ids: [id, "b,mg2"],
          names: ["a,Edge, East", "b,Edge, West"],
          grouped: ["label:workload", "node"],
          labels: { workload: [["a"], ["b"]], service: [["Billing"], ["Storage"]] },
        },
      },
    })
    chart.updateDimensions()
    expect(chart.getDimensionName(id)).toBe("Billing,Edge, East")
    expect(chart.getRawDimensionName("b,mg2", 1)).toBe("Edge, West")
    chart.updateAttribute("nodesById", { node1: { name: "Web, East" } })
    expect(chart.getDimensionName(id)).toBe("Billing,Web, East")
    expect(chart.getRawDimensionName(id)).toBe("a,Edge, East")
    expect(chart.getTableRowTarget(id)).toEqual({ nodeId: "node1", labels: { workload: "a" } })
  })

  it("preserves a comma in the hostname before the context in a grouped table", () => {
    const id = "a,mg1,traffic"
    const { chart } = makeTestChart({
      attributes: {
        groupByLabelDisplay: { port: ["alias"] },
        nodes: { node1: { mg: "mg1", nm: "Edge, East" } },
        viewDimensions: {
          ids: [id],
          names: ["a,Edge, East,traffic"],
          grouped: ["label:port", "node", "context"],
          labels: { alias: [["WAN"]] },
        },
      },
    })
    chart.updateDimensions()
    expect(chart.getDimensionName(id)).toBe("WAN,Edge, East,traffic")
    expect(chart.getTableCellTarget(id)).toEqual({
      nodeId: "node1",
      labels: { port: "a" },
      context: "traffic",
    })
  })

  it("distinguishes identical service and host names without changing per-node table labels", () => {
    const ids = ["a,mg1", "b,mg2"]
    const { chart } = makeTestChart({
      attributes: {
        groupByLabelDisplay: { workload: ["service"] },
        viewDimensions: {
          ids,
          names: ["a,worker", "b,worker"],
          grouped: ["label:workload", "node"],
          labels: { service: [["Billing"], ["Billing"]] },
        },
      },
    })
    chart.updateDimensions()
    const names = () => ids.map(id => chart.getDimensionName(id))
    const labels = () => ids.map(id => chart.getLegendLabel(id) || chart.getDimensionName(id))
    expect(new Set(names()).size).toBe(2)
    expect(new Set(labels()).size).toBe(2)
    expect(ids.map(id => chart.getDimensionName(id, 0))).toEqual(["Billing", "Billing"])
    expect(ids.map(id => chart.getRawDimensionName(id))).toEqual(["a,worker", "b,worker"])
    chart.updateAttribute("nodesById", { mg1: { name: "east" }, mg2: { name: "west" } })
    expect(names()).toEqual(["Billing,east", "Billing,west"])
    expect(labels()).toEqual(["east · Billing", "west · Billing"])
    chart.updateAttribute("nodesById", { mg1: { name: "shared" }, mg2: { name: "shared" } })
    expect(new Set(names()).size).toBe(2)
    expect(new Set(labels()).size).toBe(2)
  })

  it("qualifies duplicate node names with their IP when it distinguishes them", () => {
    const ids = ["a,mg1", "b,mg2", "c,mg3"]
    const { chart } = makeTestChart({
      attributes: {
        groupByLabelDisplay: { workload: ["service"] },
        nodes: { n1: { mg: "mg1" }, n2: { mg: "mg2" }, n3: { mg: "mg3" } },
        viewDimensions: {
          ids,
          names: ["a,worker", "b,worker", "c,db"],
          grouped: ["label:workload", "node"],
          labels: { service: [["Billing"], ["Billing"], ["Storage"]] },
        },
      },
    })
    chart.updateDimensions()
    const node = (ip, name) => ({ name, labels: { _net_default_iface_ip: ip } })
    const nodes = { n1: node("10.0.0.1"), n2: node("10.0.0.2"), n3: node("10.0.0.3") }
    chart.updateAttribute("nodesById", nodes)
    expect(ids.map(id => chart.getDimensionName(id, 1))).toEqual([
      "worker (10.0.0.1)",
      "worker (10.0.0.2)",
      "db",
    ])
    chart.updateAttribute("nodesById", {
      n1: node("10.0.0.1", "East"),
      n2: node("10.0.0.2", "East"),
    })
    expect(chart.getLegendLabel(ids[0])).toBe("East (10.0.0.1) · Billing")
    expect(chart.getDimensionName(ids[1])).toBe("Billing,East (10.0.0.2)")
    expect(chart.getRawDimensionName(ids[1])).toBe("b,worker")
    expect(chart.getTableRowTarget(ids[1])).toEqual({ nodeId: "n2", labels: { workload: "b" } })
    for (const ip of ["unknown", "10.0.0.1"]) {
      chart.updateAttribute("nodesById", { n1: node(ip), n2: node(ip) })
      expect(chart.getDimensionName(ids[0])).toBe("Billing,worker (mg1)")
      expect(chart.getDimensionName(ids[1])).toBe("Billing,worker (mg2)")
    }
  })

  it("searches by the display label or original value and refreshes aliases for stable IDs", () => {
    const chart = setup({ aliases: [["Uplink"], ["[unset]"]] })
    const { result, rerender } = renderHookWithChart(useFilteredDimensionIds, {
      chart,
      otherOptions: { initialProps: "Uplink" },
    })
    expect(result.current).toEqual(["ae3.0"])
    act(() =>
      chart.updateAttribute("viewDimensions", {
        ...chart.getAttribute("viewDimensions"),
        labels: { if_alias: [["Core"], ["[none]"]] },
      })
    )
    expect(result.current).toEqual([])
    rerender("ae3")
    expect(result.current).toEqual(["ae3.0"])
    rerender("Core")
    expect(result.current).toEqual(["ae3.0"])
    expect(chart.getDimensionName("et-1/0/0")).toBe("et-1/0/0")
    act(() => chart.updateAttribute("groupByLabelDisplay", {}))
    expect(result.current).toEqual([])
  })
})
