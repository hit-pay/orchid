import { describe, it, expect, vi } from 'vitest'
import { watch, nextTick } from 'vue'
import { useUploadFileProgress } from '@/orchidui-core/composables/uploadFileProgress.js'

// HIT-22571: with several files selected at once, each file's data URL must land on that
// file's own entry. Before the fix, the FileReader wrote by loop index into a list built
// with `unshift`, so an image was uploaded under another file's name and caption.

const makeFile = (name) => new File([`contents of ${name}`], name, { type: 'image/png' })

const select = (onChangeFile, files) => {
  onChangeFile({ target: { files, value: 'C:\\fakepath\\x' } })
}

const decode = (dataUrl) => atob(dataUrl.split(',')[1])

const waitForLoaded = (currentFiles) =>
  vi.waitFor(() => {
    expect(currentFiles.value.every((f) => f.isLoaded)).toBe(true)
  })

const setup = () => useUploadFileProgress(10, vi.fn(), 'png,jpg,jpeg')

describe('useUploadFileProgress', () => {
  it.each([1, 2, 3, 4])('keeps each file paired with its own data with %i files', async (count) => {
    const { currentFiles, onChangeFile } = setup()
    const files = Array.from({ length: count }, (_, i) => makeFile(`photo-${i + 1}.png`))

    select(onChangeFile, files)
    await waitForLoaded(currentFiles)

    expect(currentFiles.value).toHaveLength(count)
    for (const entry of currentFiles.value) {
      expect(decode(entry.fileUrl)).toBe(`contents of ${entry.fileName}`)
      expect(entry.file.name).toBe(entry.fileName)
    }
  })

  it('keeps files paired when adding to a list that already has files', async () => {
    const { currentFiles, onChangeFile } = setup()

    select(onChangeFile, [makeFile('first.png')])
    await waitForLoaded(currentFiles)
    select(onChangeFile, [makeFile('second.png'), makeFile('third.png')])
    await waitForLoaded(currentFiles)

    expect(currentFiles.value.map((f) => f.fileName)).toEqual([
      'third.png',
      'second.png',
      'first.png'
    ])
    for (const entry of currentFiles.value) {
      expect(decode(entry.fileUrl)).toBe(`contents of ${entry.fileName}`)
    }
  })

  it('shows each file its own read progress', async () => {
    // happy-dom's FileReader fires no `progress` events, so drive them by hand:
    // every reader reports 10 bytes read of its own file's size.
    class ProgressReader extends EventTarget {
      readAsDataURL(file) {
        setTimeout(() => {
          this.dispatchEvent(Object.assign(new Event('loadstart'), { total: file.size }))
          this.dispatchEvent(Object.assign(new Event('progress'), { loaded: 10 }))
        })
      }
    }
    vi.stubGlobal('FileReader', ProgressReader)
    try {
      const { currentFiles, onChangeFile } = setup()
      const small = new File(['x'.repeat(20)], 'small.png')
      const large = new File(['x'.repeat(40)], 'large.png')

      select(onChangeFile, [small, large])
      await vi.waitFor(() => {
        expect(currentFiles.value.every((f) => f.progress > 0)).toBe(true)
      })

      const progressOf = (name) => currentFiles.value.find((f) => f.fileName === name).progress
      expect(progressOf('small.png')).toBe(50)
      expect(progressOf('large.png')).toBe(25)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('updates the entries reactively as the files load', async () => {
    const { currentFiles, onChangeFile } = setup()
    const seen = new Set()
    watch(
      currentFiles,
      (files) => files.filter((f) => f.isLoaded).forEach((f) => seen.add(f.fileName)),
      { deep: true }
    )

    select(onChangeFile, [makeFile('a.png'), makeFile('b.png')])
    await waitForLoaded(currentFiles)
    await nextTick()

    expect([...seen].sort()).toEqual(['a.png', 'b.png'])
  })
})
