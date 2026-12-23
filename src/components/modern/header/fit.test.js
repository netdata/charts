import { getDetail, getNextLevel, maxLevel, minTitleWidth } from "./fit"

const measure = overrides => ({
  level: 0,
  rowWidth: 600,
  leftWidth: 300,
  rightWidth: 288,
  gap: 12,
  titleShown: 200,
  titleNatural: 200,
  leftOverflow: 0,
  widths: {},
  ...overrides,
})

describe("getDetail", () => {
  it("drops the zoom chip, then the ask label, then shortens the pill and the alert in turn", () => {
    expect([0, 1, 2, 3, 4, 5, 6].map(getDetail)).toEqual([
      { zoom: true, askLabel: true, pill: "full", attention: "full" },
      { zoom: false, askLabel: true, pill: "full", attention: "full" },
      { zoom: false, askLabel: false, pill: "full", attention: "full" },
      { zoom: false, askLabel: false, pill: "short", attention: "full" },
      { zoom: false, askLabel: false, pill: "short", attention: "label" },
      { zoom: false, askLabel: false, pill: "rate", attention: "label" },
      { zoom: false, askLabel: false, pill: "rate", attention: "dot" },
    ])
  })
})

describe("getNextLevel", () => {
  it("keeps the level while the row is not laid out, as in jsdom or a hidden chart", () => {
    const unsized = { rowWidth: 0, leftWidth: 0, rightWidth: 0, titleShown: 0, titleNatural: 0 }

    expect(getNextLevel(measure(unsized))).toBe(0)
    expect(getNextLevel(measure({ ...unsized, level: 3, widths: { 2: 0 } }))).toBe(3)
  })

  it("keeps the level while the title shows in full", () => {
    expect(getNextLevel(measure())).toBe(0)
  })

  it("steps down one level when the title is cut below the minimum title width", () => {
    expect(
      getNextLevel(measure({ level: 2, titleShown: minTitleWidth - 10, titleNatural: 400 }))
    ).toBe(3)
  })

  it("keeps more detail for a short title than for a long one at the same width", () => {
    const cut = { rowWidth: 380, leftWidth: 80, titleShown: 60 }

    expect(getNextLevel(measure({ ...cut, titleNatural: 60 }))).toBe(0)
    expect(getNextLevel(measure({ ...cut, titleNatural: 400 }))).toBe(1)
  })

  it("steps down when the row overflows without a title", () => {
    expect(
      getNextLevel(
        measure({ rowWidth: 300, leftWidth: 100, titleShown: 0, titleNatural: 0, level: 1 })
      )
    ).toBe(2)
  })

  it("steps down while other left-side content is clipped, even without a title", () => {
    expect(
      getNextLevel(
        measure({
          rowWidth: 450,
          leftWidth: 10,
          leftOverflow: 50,
          rightWidth: 428,
          titleShown: 0,
          titleNatural: 0,
        })
      )
    ).toBe(1)
  })

  it("stops at the last level", () => {
    expect(getNextLevel(measure({ level: maxLevel, titleShown: 0, titleNatural: 400 }))).toBe(
      maxLevel
    )
  })

  it("steps up when the remembered width of the fuller level leaves the title enough room", () => {
    expect(
      getNextLevel(
        measure({
          level: 3,
          leftWidth: 250,
          rightWidth: 200,
          titleShown: 150,
          titleNatural: 400,
          widths: { 2: 220 },
        })
      )
    ).toBe(2)
  })

  it("stays when the fuller level would cut the title below the minimum", () => {
    expect(
      getNextLevel(
        measure({
          level: 3,
          leftWidth: 388,
          rightWidth: 200,
          titleShown: minTitleWidth + 10,
          titleNatural: 400,
          widths: { 2: 260 },
        })
      )
    ).toBe(3)
  })

  it("stays when the fuller level was never measured", () => {
    expect(
      getNextLevel(measure({ level: 3, rightWidth: 200, titleShown: 400, titleNatural: 400 }))
    ).toBe(3)
  })

  it("does not oscillate: the level it steps up to keeps the title room it predicted", () => {
    const rowWidth = 500
    const leftFixed = 60
    const gap = 12
    const titleNatural = 400
    const widths = { 0: 330, 1: 330, 2: 290, 3: 250, 4: 190, 5: 170, 6: 140 }
    const layout = level => {
      const titleShown = Math.max(
        0,
        Math.min(titleNatural, rowWidth - gap - widths[level] - leftFixed)
      )
      return measure({
        level,
        rowWidth,
        gap,
        rightWidth: widths[level],
        leftWidth: leftFixed + titleShown,
        titleShown,
        titleNatural,
        widths,
      })
    }

    const visited = [0]
    for (let step = 0; step < 12; step++) visited.push(getNextLevel(layout(visited.at(-1))))

    expect(visited.slice(0, 4)).toEqual([0, 1, 2, 2])
    expect(new Set(visited.slice(3))).toEqual(new Set([2]))
  })
})
