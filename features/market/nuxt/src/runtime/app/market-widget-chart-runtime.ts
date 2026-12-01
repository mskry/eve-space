import { use } from 'echarts/core'
import { BarChart, LineChart } from 'echarts/charts'
import {
  AriaComponent,
  DataZoomComponent,
  GridComponent,
  MarkAreaComponent,
  MarkLineComponent,
  TooltipComponent,
} from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import VueChart from 'vue-echarts'

export const registerMarketWidgetChart = () => {
  use([
    LineChart,
    BarChart,
    GridComponent,
    TooltipComponent,
    DataZoomComponent,
    MarkLineComponent,
    MarkAreaComponent,
    AriaComponent,
    CanvasRenderer,
  ])
  return VueChart
}
