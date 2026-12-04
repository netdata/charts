import getRowTarget from "./rowTarget"

const item = (level, groupedBy, label = "Name") => ({ level, groupedBy, label })

describe("drill down row target", () => {
  const levels = ["node", "instance", "dimension"]

  it("names a node by its id", () => {
    expect(getRowTarget(item(0, { node: "node-1" }, "Node 1"), levels, [])).toEqual({
      kind: "node",
      id: "node-1",
      value: "node-1",
      name: "Node 1",
    })
  })

  it("names an instance by its key and node once the node is in the path", () => {
    expect(
      getRowTarget(item(1, { node: "node-1", instance: "disk.vda" }, "disk.vda"), levels, [])
    ).toEqual({
      kind: "instance",
      id: "disk.vda@node-1",
      value: "disk.vda@node-1",
      nodeId: "node-1",
      name: "disk.vda",
    })
  })

  it("takes an instance that already carries its node as it is", () => {
    expect(
      getRowTarget(item(0, { instance: "disk.vda@node-1" }), ["instance", "dimension"], [])
    ).toMatchObject({ kind: "instance", id: "disk.vda@node-1", nodeId: "node-1" })
  })

  it("offers no instance while its node is unknown", () => {
    expect(getRowTarget(item(0, { instance: "disk.vda" }), ["instance", "node"], [])).toBeNull()
  })

  it("names a dimension by its id", () => {
    expect(
      getRowTarget(item(2, { node: "n", instance: "i", dimension: "reads" }), levels, [])
    ).toMatchObject({ kind: "dimension", id: "reads", value: "reads" })
  })

  it("names a label value under its only key", () => {
    expect(getRowTarget(item(0, { label: "sda" }), ["label"], ["device"])).toMatchObject({
      kind: "label",
      labelKey: "device",
      id: "sda",
      value: "sda",
    })
  })

  it.each([[[]], [["device", "mount"]]])("offers no label under keys %j", labelKeys => {
    expect(getRowTarget(item(0, { label: "sda" }), ["label"], labelKeys)).toBeNull()
  })

  it("offers nothing for a level it cannot filter by", () => {
    expect(getRowTarget(item(0, { context: "disk.io" }), ["context"], [])).toBeNull()
    expect(getRowTarget(item(0, {}), ["node"], [])).toBeNull()
  })
})
