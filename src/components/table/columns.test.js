import { makeTestChart } from "@jest/testUtilities"
import systemLoadLine from "../../../fixtures/systemLoadLine"
import { compareBasic, findDimensionId, valueColumn } from "./columns"

describe("table value columns", () => {
  it("finds a dimension in grouped arrays", () => {
    expect(findDimensionId(["ctx,read", "ctx,write"], "write")).toBe("ctx,write")
  })

  it("accepts a grouped leaf containing one dimension", () => {
    expect(findDimensionId("ctx,read", "read")).toBe("ctx,read")
  })

  it("returns undefined for missing grouped dimensions", () => {
    expect(findDimensionId(null, "read")).toBeUndefined()
  })

  describe("compareBasic", () => {
    it("orders missing values consistently against zero", () => {
      expect(Math.sign(compareBasic(null, 0))).toBe(-Math.sign(compareBasic(0, null)))
      expect(compareBasic(null, 0)).not.toBe(0)
      expect(compareBasic(null, null)).toBe(0)
      expect(compareBasic(undefined, null)).toBe(0)
    })
  })

  describe("value sorting", () => {
    const makeSorter = async () => {
      const { chart } = makeTestChart({ attributes: { chartLibrary: "table" } })
      chart.doneFetch(systemLoadLine[0])
      await new Promise(resolve => setTimeout(resolve, 0))
      const [first] = chart.getVisibleDimensionIds()
      const { sortingFn } = valueColumn(chart, { keys: ["ctx", "dim"] })
      const withCell = { original: { ids: [first], contextGroups: { ctx: { dim: first } } } }
      const withoutCell = { original: { ids: [first], contextGroups: {} } }
      return { sortingFn, withCell, withoutCell }
    }

    it("sorts rows without a cell consistently before rows with a value", async () => {
      const { sortingFn, withCell, withoutCell } = await makeSorter()

      expect(sortingFn(withoutCell, withCell)).toBe(-1)
      expect(sortingFn(withCell, withoutCell)).toBe(1)
      expect(sortingFn(withoutCell, withoutCell)).toBe(0)
    })
  })
})
