const clearClickedPoint = chart => {
  const draft = chart.getAttribute("draftAnnotation")
  const attributes =
    draft?.status === "editing" ? { clickX: null } : { draftAnnotation: null, clickX: null }

  chart.updateAttributes(attributes)
  chart.trigger("clickPointClear")
  chart.sdk.trigger("clickPointClear", chart)
}

export default clearClickedPoint
