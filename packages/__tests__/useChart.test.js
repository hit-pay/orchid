import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { mount } from '@vue/test-utils'

const { init, instance } = vi.hoisted(() => {
  const instance = { setOption: vi.fn(), resize: vi.fn(), dispose: vi.fn() }
  return { instance, init: vi.fn(() => instance) }
})

vi.mock('echarts', () => ({ init, use: vi.fn() }))
vi.mock('echarts/features', () => ({ LegacyGridContainLabel: {} }))

const { useChart } = await import('../dashboard/src/Dashboard/composables/useChart.js')

const Chart = defineComponent({
  props: { onResize: Function },
  setup(props) {
    const el = ref()
    useChart(el, ref({ series: [] }), { onResize: props.onResize })
    return () => h('div', { ref: el })
  }
})

let wrapper

describe('useChart', () => {
  beforeEach(() => vi.clearAllMocks())
  afterEach(() => wrapper?.unmount())

  it('resizes the chart in place when the window resizes, so its animation does not replay', () => {
    wrapper = mount(Chart, { attachTo: document.body })

    window.dispatchEvent(new Event('resize'))

    expect(instance.resize).toHaveBeenCalledTimes(1)
    expect(instance.dispose).not.toHaveBeenCalled()
    expect(init).toHaveBeenCalledTimes(1)
  })

  it('tells the chart it was resized, so it can move what it placed in pixels', () => {
    const onResize = vi.fn()
    wrapper = mount(Chart, { props: { onResize }, attachTo: document.body })

    window.dispatchEvent(new Event('resize'))

    expect(onResize).toHaveBeenCalledTimes(1)
    expect(instance.resize.mock.invocationCallOrder[0]).toBeLessThan(
      onResize.mock.invocationCallOrder[0]
    )
  })

  it('disposes the chart and stops listening when unmounted', () => {
    wrapper = mount(Chart, { attachTo: document.body })

    wrapper.unmount()
    wrapper = null
    window.dispatchEvent(new Event('resize'))

    expect(instance.dispose).toHaveBeenCalledTimes(1)
    expect(instance.resize).not.toHaveBeenCalled()
  })
})
