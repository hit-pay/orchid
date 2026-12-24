import { ref } from 'vue'

const validateImageExtension = (file, extensions) => {
  // 'image/png,image/jpeg,image/gif,application/pdf'
  // 'png,jpg,gif,pdf'
  // '.png,.jpg,.gif,.pdf'

  // TODO : need more file validation
  // 'images/*' :: not ready
  // 'application/*' :: not ready
  const allowedExtensions = extensions.split(',')
  const extension = file.name.split('.').pop().toLowerCase()

  return allowedExtensions.find((ext) => {
    return ext.includes(extension)
  })
}
export const useUploadFileProgress = (
  maxSize,
  emit,
  acceptExtensions,
  validateAcceptFileType = false
) => {
  const currentFiles = ref([])
  const isErrorMaxSize = ref(false)
  const onChangeFile = (event, singleFileUpload = false) => {
    const uploadFiles = [...event.target.files].filter((f) => {
      const checkExist = !currentFiles.value.some((file) => file.fileName === f.name)
      if (!checkExist) {
        emit('fileExist')
      }
      if (validateAcceptFileType) {
        const checkExt = validateImageExtension(f, acceptExtensions)
        if (!checkExt) {
          emit('invalidFileType')
        }
        return checkExist && checkExt
      } else {
        return checkExist
      }
    })

    // Reset the input value so selecting the same file again re-fires `change`.
    // Without this, re-uploading an identical file (e.g. after it was rejected
    // for exceeding maxSize) produces no event and no re-validation.
    // Deferred so listeners that read `event.target.files` during this same
    // event (e.g. bubbling native `change` handlers) still see the selected
    // files before the input is cleared.
    const inputEl = event.target
    if (inputEl) {
      setTimeout(() => {
        inputEl.value = ''
      })
    }

    isErrorMaxSize.value =
      uploadFiles.reduce((acc, file) => acc + file.size, 0) > maxSize * 1024 * 1024

    if (isErrorMaxSize.value) {
      emit('onExceedMaxFileSize', uploadFiles)

      return
    }
    for (let i = 0; i < uploadFiles.length; i++) {
      const file = uploadFiles[i]
      const reader = new FileReader()
      const formData = new FormData()
      formData.append('file', file)
      currentFiles.value.unshift({
        file: file,
        fileName: file.name,
        link: file.link,
        progress: 0,
        fileUrl: '',
        totalSize: 0,
        isLoaded: false,
        extension: file.name.split('.').at(-1) || 'png'
      })
      // Bind the reader to this file's own (reactive) entry, not to the loop index:
      // `unshift` reverses the order, so `currentFiles[i]` is usually another file's entry.
      const entry = currentFiles.value[0]
      emit('update:modelValue', !singleFileUpload ? currentFiles.value : entry)
      if (file) {
        addListeners(reader, entry)
        reader.readAsDataURL(file)
      }
    }
  }

  const handleEventFile = (event, reader, entry) => {
    if (!event.type) return
    const loadStart = () => {
      entry.totalSize = event.total
    }
    const loadEndFile = () => {
      entry.fileUrl = reader.result
      entry.isLoaded = true
    }
    const progressFile = () => {
      entry.progress = Number(((event.loaded / entry.totalSize) * 100).toFixed(2))
    }

    const fileListeners = {
      loadstart: loadStart,
      loadend: loadEndFile,
      load: loadEndFile,
      progress: progressFile
    }
    fileListeners[event.type]()
  }

  const addListeners = (reader, entry) => {
    reader.addEventListener('loadstart', (e) => handleEventFile(e, reader, entry))
    reader.addEventListener('load', (e) => handleEventFile(e, reader, entry))
    reader.addEventListener('loadend', (e) => handleEventFile(e, reader, entry))
    reader.addEventListener('progress', (e) => handleEventFile(e, reader, entry))
    reader.addEventListener('error', (e) => handleEventFile(e, reader, entry))
    reader.addEventListener('abort', (e) => handleEventFile(e, reader, entry))
  }

  const onDeleteFile = (index) => {
    let selected = currentFiles.value.find((_, i) => i === index)
    currentFiles.value = currentFiles.value.filter((c) => c !== selected)

    emit('onRemoveFile', selected)

    emit('update:modelValue', currentFiles.value.length > 0 ? currentFiles.value : null)
  }
  return {
    isErrorMaxSize,
    currentFiles,
    onChangeFile,
    onDeleteFile
  }
}
