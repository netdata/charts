import { Flex } from "@netdata/netdata-ui"
import Controls from "./controls"
import Table from "./table"
import { Bones, Note } from "../parts"
import useData from "../../correlate/useData"

const Correlate = () => {
  const { loading, error, data } = useData()
  const hasData = data?.length > 0

  return (
    <Flex flex column gap={3} height={{ min: "0px", base: "100%" }} overflow="hidden">
      {!hasData && (
        <Flex alignItems="center" gap={2} flexWrap flex={false}>
          <Controls />
        </Flex>
      )}

      {error && <Note color="error">The scan did not load: {error}</Note>}

      {loading && !hasData && <Bones />}

      {!loading && !error && data?.length === 0 && <Note>No correlated metrics found.</Note>}

      {hasData && <Table data={data} />}
    </Flex>
  )
}

export default Correlate
