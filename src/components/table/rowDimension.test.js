import { getRowDimensionId } from "../modern/table/scale"

it("resolves the metric shared by the exact row and column when interface names overlap", () => {
  const first = "in,1/10,node,traffic"
  const second = "in,1/1,node,traffic"
  const errors = "in,1/1,node,errors"
  const row = {
    key: "1/1",
    ids: [second, errors],
    contextGroups: { traffic: { in: [first, second] }, errors: { in: errors } },
  }

  expect(getRowDimensionId("traffic", "in", row)).toBe(second)
  expect(getRowDimensionId("errors", "in", row)).toBe(errors)
  expect(getRowDimensionId("missing", "in", row)).toBeUndefined()
})
