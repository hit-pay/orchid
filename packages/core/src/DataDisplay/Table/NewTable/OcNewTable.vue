<template>
  <div>
    <div class="border border-oc-gray-200 rounded-lg overflow-hidden">
      <div v-if="$slots.before" class="border-b border-oc-gray-200">
        <slot name="before" />
      </div>

      <div ref="scrollContainerRef" class="w-full" :class="{ 'overflow-auto': !isLoading }">
        <table
          ref="tableRef"
          class="w-full text-left text-[13px] border-oc-gray-200"
          style="table-layout: fixed"
        >
          <thead>
            <tr>
              <th
                v-if="isExpand"
                class="p-0 bg-oc-gray-50 border-r border-oc-gray-200 sticky left-0 z-30"
                data-expand-column
              >
                <div class="flex p-3 items-center min-h-[35px] border-b border-oc-text-200"></div>
              </th>
              <th
                v-if="isSelectable"
                class="p-0 bg-oc-gray-50 border-r border-oc-gray-200 sticky z-30"
                :class="isExpand ? 'left-[31px]' : 'left-0'"
                data-checkbox-column
              >
                <div class="flex p-3 items-center min-h-[35px] border-b border-oc-text-200">
                  <Checkbox
                    class="items-center"
                    :model-value="areAllSelectableSelected"
                    @update:model-value="selectAllRows"
                  />
                </div>
              </th>

              <th
                v-for="(header, index) in headers"
                :key="header.key"
                class="p-0 bg-oc-gray-50"
                :class="[
                  isScrolledToLeft && !index ? 'shadow-left' : '',
                  header.headerClass,
                  getStickyClasses(header, header.key, true),
                  header.key === 'actions' ? 'cursor-default' : 'cursor-pointer',
                  isLoading ? 'pointer-events-none' : ''
                ]"
                @click="handleSort(header.key, $event)"
              >
                <div
                  class="px-5 py-3 truncate min-h-[34px] font-medium text-xs border-b border-oc-text-200 uppercase flex items-center gap-2 justify-between w-full"
                  :class="{ 'h-[inherit]': header.key === 'actions' }"
                >
                  <Tooltip
                    v-if="header.leftTooltip"
                    :popper-options="{ strategy: 'fixed' }"
                    is-popover
                  >
                    <Icon
                      :name="header.leftIcon"
                      width="16"
                      height="16"
                      class="text-oc-text-400"
                      v-bind="header.leftIconProps"
                    />
                    <template #popper>
                      <slot :name="`header-${header.key}-left-tooltip`">
                        <div class="text-oc-text-400 text-sm normal-case font-medium px-3 py-2">
                          {{ header.leftTooltip }}
                        </div>
                      </slot>
                    </template>
                  </Tooltip>
                  {{ header.label }}
                  <Tooltip v-if="header.tooltip" :popper-options="{ strategy: 'fixed' }">
                    <Icon name="information" width="16" height="16" class="text-oc-text-400" />
                    <template #popper>
                      <slot :name="`header-${header.key}-tooltip`">
                        <div class="text-oc-text-400 text-sm normal-case font-medium px-3 py-2">
                          {{ header.tooltip }}
                        </div>
                      </slot>
                    </template>
                  </Tooltip>
                </div>
              </th>
            </tr>
          </thead>

          <tbody v-if="!isLoading">
            <OcTableRow
              v-for="(row, index) in sortedFields"
              :key="getRowKey(row)"
              :headers="headers"
              :row="row"
              :index="index"
              :is-expand="isExpand"
              :is-selected="selectedIndex === index"
              :is-selectable="isSelectable"
              :sorted-fields="sortedFields"
              :selected-rows="selectedRows"
              :select-row="selectRow"
              :get-row-key="getRowKey"
              :get-sticky-classes="getStickyClasses"
              :is-row-disabled="isRowDisabled"
              @toggle-children="recreateResizeHandles"
              @click:col="onClickRow"
            >
              <template v-for="name in Object.keys($slots)" #[name]="slotData">
                <slot :name="name" v-bind="slotData" />
              </template>
            </OcTableRow>
            <slot name="after-rows" />
          </tbody>

          <tbody v-else>
            <tr>
              <td>
                <div
                  :style="loadingCellStyle"
                  class="flex flex-col justify-center items-center py-10 gap-y-4 bg-white relative z-100"
                >
                  <Icon
                    name="loading-2"
                    width="32"
                    height="32"
                    class="text-oc-text-400 motion-safe:animate-spin"
                  ></Icon>
                  <div v-if="showLoadingText" class="flex flex-col text-center gap-y-2">
                    <span class="font-medium">Fetching data</span>
                    <span class="text-oc-text-400 text-sm"
                      >Loading data, this may take a few moments..</span
                    >
                  </div>
                </div>
              </td>
            </tr>
          </tbody>
        </table>

        <slot v-if="!fields.length && !isLoading" name="empty" />
      </div>
    </div>
    <slot name="after" />
  </div>
</template>

<script setup>
import { computed, ref, onMounted, onUnmounted, nextTick, watch } from 'vue'
import { Icon, Checkbox, Tooltip } from '@/orchidui-core'
import OcTableRow from './OcTableRow.vue'

const props = defineProps({
  /**
   * Full table structure object (required).
   *
   * `headers` — array of `{ key, label, headerClass?, width?, minWidth?, stickyLeft?, tooltip?, leftTooltip?, leftIcon?, disableClickRow? }`
   * `fields`  — array of row data objects keyed to header keys; each row may have `children` for expandable sub-rows
   * `isSelectable` — show row checkboxes
   * `isExpand`     — enable expandable child rows via `row.children`
   */
  options: {
    type: Object,
    required: true
  },
  /**
   * Field name (or function) used to uniquely identify each row for selection.
   * If a string, `row[rowKey]` is used. If a function, receives the row and returns a key.
   */
  rowKey: {
    type: [String, Function],
    default: 'id'
  },
  /** Currently selected rows (v-model:selected). Array of row data objects. */
  selected: {
    type: Array,
    default: () => []
  },
  /** Highlight a specific row by index (0-based). Set -1 to clear. */
  selectedIndex: {
    type: Number,
    default: -1
  },
  /** Show a loading spinner overlay while data is being fetched. */
  isLoading: {
    type: Boolean,
    default: false
  },
  /**
   * Number of rows worth of height to reserve while loading, so the table keeps
   * its populated height (matching the design) instead of collapsing to a small
   * spinner and jumping when data arrives.
   */
  loadingRows: {
    type: Number,
    default: 0
  },
  /**
   * Rows that cannot be selected. Array of row data objects, matched against
   * each row by `rowKey`. Their selection checkbox is hidden and they are
   * excluded from the select-all action.
   */
  disabledRows: {
    type: Array,
    default: () => []
  }
})

const emit = defineEmits({
  /** Selected rows changed. Payload: array of selected row objects. */
  'update:selected': [],
  /** A non-actions column cell was clicked. Payload: `{ field, header }`. */
  'click:row': []
})

const fields = computed(() => (!props.isLoading ? (props.options?.fields ?? []) : []))
const headers = computed(() => props.options?.headers ?? [])
const isSelectable = computed(() => (!props.isLoading ? props.options?.isSelectable : false))
const isExpand = computed(() => (props.options?.isExpand && !props?.isLoading) ?? false)

const getRowKey = computed(() =>
  typeof props.rowKey === 'function' ? props.rowKey : (row) => row[props.rowKey]
)
const selectedRows = computed({
  get() {
    return props.selected || []
  },
  set(rows) {
    emit('update:selected', rows)
  }
})

const sortedFields = computed(() => fields.value)

const isRowDisabled = (row) =>
  props.disabledRows.some((r) => (typeof r === 'string' ? r : getRowKey.value(r)) === getRowKey.value(row))

const selectableRows = computed(() => fields.value.filter((row) => !isRowDisabled(row)))

// True only when every selectable row is actually selected. Checking membership
// (not array lengths) keeps this correct even when `selected` includes disabled
// rows, which would otherwise make a raw length comparison report a false "all".
const areAllSelectableSelected = computed(() => {
  if (!selectableRows.value.length) return false
  const selectedKeys = new Set(selectedRows.value.map((r) => getRowKey.value(r)))
  return selectableRows.value.every((row) => selectedKeys.has(getRowKey.value(row)))
})

const COLUMN_WIDTH = {
  DEFAULT: 125,
  ACTIONS: 32
}

let isDragging = false
let suppressClick = false

const handleSort = () => {
  if (suppressClick) {
    suppressClick = false
  }
}

const tableRef = ref(null)
const scrollContainerRef = ref(null)
let curCol = null
let nxtCol = null
let pageX = null
let curColWidth = null
let nxtColWidth = null
const isScrolledToLeft = ref(true)

// Approximate height of a single populated row, used to reserve space so the
// loading state matches the eventual table height.
const LOADING_ROW_HEIGHT = 44

const loadingCellStyle = computed(() => ({
  width: scrollContainerRef.value?.offsetWidth
    ? `${scrollContainerRef.value.offsetWidth}px`
    : undefined,
  ...(props.loadingRows ? { minHeight: `${props.loadingRows * LOADING_ROW_HEIGHT}px` } : {})
}))

const showLoadingText = ref(false)
let loadingTimeout = null

watch(
  () => props.isLoading,
  (newVal) => {
    if (newVal) {
      showLoadingText.value = false
      if (loadingTimeout) clearTimeout(loadingTimeout)
      loadingTimeout = setTimeout(() => {
        if (props.isLoading) {
          showLoadingText.value = true
        }
      }, 3000)
    } else {
      showLoadingText.value = false
      if (loadingTimeout) {
        clearTimeout(loadingTimeout)
        loadingTimeout = null
      }
    }
  }
)

const createDiv = (columnElement) => {
  // Remove any existing resize handle with data-resize-handle="true"
  const existingHandle = columnElement.querySelector('div[data-resize-handle="true"]')
  if (existingHandle) {
    columnElement.removeChild(existingHandle)
  }

  const div = document.createElement('div')
  div.classList.add('shadow-line')
  div.style.top = '0'
  div.style.right = '0'
  div.style.width = '8px'
  div.style.position = 'absolute'
  div.style.cursor = 'col-resize'
  div.style.userSelect = 'none'
  div.style.borderRight = '1px solid var(--oc-gray-200)'
  div.setAttribute('data-resize-handle', 'true')
  return div
}

const paddingDiff = (col) => {
  if (getStyleVal(col, 'box-sizing') == 'border-box') {
    return 0
  }

  const padLeft = getStyleVal(col, 'padding-left')
  const padRight = getStyleVal(col, 'padding-right')
  return parseInt(padLeft) + parseInt(padRight)
}

const getStyleVal = (elm, css) => {
  return window.getComputedStyle(elm, null).getPropertyValue(css)
}

const setListeners = (div) => {
  div.addEventListener('mousedown', function (e) {
    e.preventDefault()
    e.stopPropagation()

    curCol = e.target.parentElement
    nxtCol = curCol.nextElementSibling

    const table = tableRef.value
    const scrollLeft = table ? table.scrollLeft : 0

    pageX = e.pageX + scrollLeft

    const padding = paddingDiff(curCol)

    curColWidth = curCol.offsetWidth - padding
    if (nxtCol) {
      nxtColWidth = nxtCol.offsetWidth - padding
    }
  })

  // Prevent header click (sort) when clicking the resize handle
  div.addEventListener('click', function (e) {
    e.preventDefault()
    e.stopPropagation()
  })

  div.addEventListener('mouseover', function (e) {
    e.target.style.borderColor = 'var(--oc-gray-500)'
  })

  div.addEventListener('mouseout', function (e) {
    e.target.style.borderColor = 'var(--oc-gray-200)'
  })
}

const handleMouseMove = (e) => {
  if (curCol) {
    isDragging = true
    // Get the table element to calculate scroll offset
    const table = tableRef.value
    const scrollLeft = table ? table.scrollLeft : 0

    // Adjust for horizontal scroll
    const adjustedPageX = e.pageX + scrollLeft
    const diffX = adjustedPageX - pageX

    // Get the header for this column to determine minimum width
    const colIndex = Array.from(curCol.parentElement.children).indexOf(curCol)
    let headerIndex = colIndex
    if (isExpand.value) headerIndex--
    if (isSelectable.value) headerIndex--

    const header = headers.value[headerIndex]
    let minWidth = COLUMN_WIDTH.DEFAULT
    if (header) {
      if (header.minWidth !== undefined) {
        minWidth = header.minWidth
      } else if (header.key === 'actions') {
        minWidth = COLUMN_WIDTH.ACTIONS
      }
      // Note: header.width is not used as minWidth during resize - only header.minWidth
    }

    // Only change the width of the current column
    const newCurWidth = Math.max(minWidth, curColWidth + diffX)
    curCol.style.width = newCurWidth + 'px'
    curCol.style.minWidth = newCurWidth + 'px'

    // Don't modify the next column - let it keep its original width
    // This will make the table wider/narrower overall
  }
}

const handleMouseUp = () => {
  if (isDragging) {
    suppressClick = true
    setTimeout(() => {
      suppressClick = false
    }, 0)
  }
  isDragging = false
  curCol = undefined
  nxtCol = undefined
  pageX = undefined
  nxtColWidth = undefined
  curColWidth = undefined
}

const clearResizeHandles = (table) => {
  if (!table) return

  const row = table.getElementsByTagName('tr')[0]
  const cols = row ? row.children : undefined
  if (!cols) return

  for (let i = 0; i < cols.length; i++) {
    const resizeHandle = cols[i].querySelector('div[style*="cursor: col-resize"]')
    if (resizeHandle) {
      cols[i].removeChild(resizeHandle)
    }
    // Reset position style
    cols[i].style.position = ''
  }
}

const resizableGrid = (table) => {
  const row = table.getElementsByTagName('tr')[0]
  const cols = row ? row.children : undefined
  if (!cols) {
    return
  }

  const tableWidth = table.parentElement.offsetWidth

  // Calculate utility columns width (checkbox, expand)
  let utilityColumnsWidth = 0
  if (isExpand.value) utilityColumnsWidth += 32
  if (isSelectable.value) utilityColumnsWidth += 32

  // Calculate available width for data columns
  const availableWidth = tableWidth - utilityColumnsWidth

  // First pass: collect column information and calculate total default width
  const columnInfo = []
  let totalDefaultWidth = 0
  let columnsWithPropsWidth = 0
  let totalPropsWidth = 0

  for (let i = 0; i < cols.length; i++) {
    const isCheckboxColumn = cols[i].hasAttribute('data-checkbox-column')
    const isExpandColumn = cols[i].hasAttribute('data-expand-column')

    if (isCheckboxColumn || isExpandColumn) {
      continue
    }

    let headerIndex = i
    if (isExpand.value) headerIndex--
    if (isSelectable.value) headerIndex--

    const header = headers.value[headerIndex]
    let minWidth = COLUMN_WIDTH.DEFAULT

    if (header) {
      if (header.minWidth !== undefined) {
        minWidth = header.minWidth
      } else if (header.key === 'actions') {
        minWidth = COLUMN_WIDTH.ACTIONS
      }
    }

    const hasPropsWidth = header && header.width !== undefined
    const hasPropsMinWidth = header && header.minWidth !== undefined
    const propsWidth = hasPropsWidth ? header.width : null
    const propsMinWidth = hasPropsMinWidth ? header.minWidth : null

    columnInfo.push({
      index: i,
      header,
      minWidth,
      hasPropsWidth,
      hasPropsMinWidth,
      propsWidth,
      propsMinWidth
    })

    if (hasPropsWidth) {
      columnsWithPropsWidth++
      totalPropsWidth += propsWidth
    } else {
      totalDefaultWidth += minWidth
    }
  }

  // Calculate if we need to distribute width evenly
  const needsDistribution = totalDefaultWidth + totalPropsWidth < availableWidth

  // Second pass: set column widths
  for (let i = 0; i < cols.length; i++) {
    const isCheckboxColumn = cols[i].hasAttribute('data-checkbox-column')
    const isExpandColumn = cols[i].hasAttribute('data-expand-column')

    if (isCheckboxColumn || isExpandColumn) {
      cols[i].style.width = '32px'
      cols[i].style.minWidth = '32px'
      continue
    }

    const colInfo = columnInfo.find((col) => col.index === i)
    if (!colInfo) continue

    let finalWidth = colInfo.minWidth
    let finalMinWidth = colInfo.minWidth

    // Set minWidth from props if available, otherwise use calculated minWidth
    if (colInfo.hasPropsMinWidth) {
      finalMinWidth = colInfo.propsMinWidth
    }

    if (needsDistribution) {
      if (colInfo.hasPropsWidth) {
        // Use width from props
        finalWidth = colInfo.propsWidth
      } else {
        // Calculate width for columns without props width
        let distributedWidth
        if (columnsWithPropsWidth === 0) {
          // No columns have props width, distribute equally among all columns
          distributedWidth = Math.max(finalMinWidth, Math.floor(availableWidth / columnInfo.length))
        } else {
          // Some columns have props width, distribute remaining width among others
          const remainingWidth = availableWidth - totalPropsWidth
          const columnsWithoutProps = columnInfo.length - columnsWithPropsWidth
          distributedWidth = Math.max(
            finalMinWidth,
            Math.floor(remainingWidth / columnsWithoutProps)
          )
        }

        finalWidth = distributedWidth
      }
    } else if (colInfo.hasPropsWidth) {
      // Use width from props even when not distributing
      finalWidth = colInfo.propsWidth
    }

    // Set initial width for each column
    if (colInfo.header && colInfo.header.key !== 'actions') {
      cols[i].style.width = finalWidth + 'px'
    }
    cols[i].style.minWidth = finalMinWidth + 'px'

    // Skip adding resize handle to the last column
    if (i < cols.length - 1) {
      const div = createDiv(cols[i])
      if (div) {
        cols[i].appendChild(div)

        // Only set position relative if not sticky
        const isStickyCol = i === 0 || i === cols.length - 1
        if (!isStickyCol) {
          cols[i].style.position = 'relative'
        }

        setListeners(div)
      }
    }
  }

  // Measure only after widths are applied: they change text wrapping and
  // therefore the table height.
  updateResizeHandleHeights(table)
}

// Handles draw the column lines, so they span the full table height. Keep them
// in sync whenever the table resizes (text wrap, fonts, window resize), or a
// stale height overflows the scroll container and adds a vertical scrollbar.
const updateResizeHandleHeights = (table) => {
  if (!table) return
  const height = table.offsetHeight + 'px'
  // Handles only exist in the header row (resizableGrid), so skip the body cells.
  const headerRow = table.getElementsByTagName('tr')[0]
  headerRow?.querySelectorAll('div[data-resize-handle="true"]').forEach((handle) => {
    if (handle.style.height !== height) handle.style.height = height
  })
}

const handleScroll = () => {
  if (scrollContainerRef.value?.scrollLeft > 0) {
    isScrolledToLeft.value = true
  } else {
    isScrolledToLeft.value = false
  }
}

let tableMutationObserver = null
let tableResizeObserver = null

function debounce(fn, delay) {
  let timer = null
  return function (...args) {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      fn.apply(this, args)
    }, delay)
  }
}

const recreateResizeHandles = () => {
  if (tableMutationObserver) tableMutationObserver.disconnect()
  if (tableRef.value) {
    clearResizeHandles(tableRef.value)
    resizableGrid(tableRef.value)
  }
  if (tableRef.value && tableMutationObserver) {
    tableMutationObserver.observe(tableRef.value, { childList: true, subtree: true })
  }
}

const debouncedRecreateResizeHandles = debounce(recreateResizeHandles, 50)

onMounted(async () => {
  await nextTick()

  setTimeout(() => {
    if (tableRef.value) {
      resizableGrid(tableRef.value)
      scrollContainerRef.value.addEventListener('scroll', handleScroll)
      handleScroll()
      tableMutationObserver = new MutationObserver(() => {
        debouncedRecreateResizeHandles()
      })
      tableMutationObserver.observe(tableRef.value, { childList: true, subtree: true })
      if (typeof ResizeObserver !== 'undefined') {
        tableResizeObserver = new ResizeObserver(() => updateResizeHandleHeights(tableRef.value))
        tableResizeObserver.observe(tableRef.value)
      }
    }
  }, 100)

  document.addEventListener('mousemove', handleMouseMove)
  document.addEventListener('mouseup', handleMouseUp)
})

onUnmounted(() => {
  document.removeEventListener('mousemove', handleMouseMove)
  document.removeEventListener('mouseup', handleMouseUp)
  if (tableMutationObserver) {
    tableMutationObserver.disconnect()
    tableMutationObserver = null
  }
  if (tableResizeObserver) {
    tableResizeObserver.disconnect()
    tableResizeObserver = null
  }
})

const getStickyClasses = (header, headerKey, isHeader = false) => {
  const classes = []
  const indexOfHeader = headers.value.findIndex((h) => h.key === headerKey)
  if (indexOfHeader === 0) {
    let leftPosition = 'left-0'
    if (isExpand.value && isSelectable.value) {
      leftPosition = 'left-[62px]'
    } else if (isExpand.value || isSelectable.value) {
      leftPosition = 'left-[31px]'
    }
    classes.push(
      `!sticky ${leftPosition} ${props.isLoading ? 'z-[0]' : isHeader ? 'z-30' : 'z-20'}`
    )
  }
  return classes.join(' ')
}

const selectRow = (row) => {
  const selectingRow = selectedRows.value.find((r) => getRowKey.value(r) === getRowKey.value(row))

  if (selectingRow) {
    selectedRows.value = selectedRows.value.filter(
      (r) => getRowKey.value(r) !== getRowKey.value(row)
    )
  } else {
    selectedRows.value = [...selectedRows.value, row]
  }
}

const selectAllRows = () => {
  if (areAllSelectableSelected.value) {
    // Deselect selectable rows, preserving any other entries (e.g. pre-selected disabled rows).
    const selectableKeys = new Set(selectableRows.value.map((r) => getRowKey.value(r)))
    selectedRows.value = selectedRows.value.filter((r) => !selectableKeys.has(getRowKey.value(r)))
  } else {
    // Add every selectable row not already selected, keeping existing selections.
    const selectedKeys = new Set(selectedRows.value.map((r) => getRowKey.value(r)))
    const toAdd = selectableRows.value.filter((r) => !selectedKeys.has(getRowKey.value(r)))
    selectedRows.value = [...selectedRows.value, ...toAdd]
  }
}

const onClickRow = (field, header) => {
  if (!header.disableClickRow && header.key !== 'actions') {
    emit('click:row', {
      field: field,
      header: header
    })
  }
}
</script>

<style>
.shadow-left .shadow-line {
  box-shadow: 6px 0 8px -2px rgba(0, 0, 0, 0.15);
}
</style>
