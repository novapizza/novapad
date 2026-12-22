import { useEditorStore, type Buffer } from '../store/editorStore'
import { relativeToFolder } from './aiProjectContext'

/**
 * Claude reads files from disk, so what's on screen has to be there first. But
 * the copy on disk may be newer than the tab's (Claude, git, another editor):
 * that one is never replaced without asking. False: don't send.
 */
export async function saveForClaude(
  folder: string,
  isActiveShared: boolean,
  saveBuffer: (id: string) => Promise<boolean>
): Promise<boolean> {
  const { buffers, activeId } = useEditorStore.getState()
  const dirty = buffers.filter(
    (b) =>
      b.isDirty &&
      b.loaded &&
      b.filePath &&
      ((isActiveShared && b.id === activeId) || relativeToFolder(b.filePath, folder) !== null)
  )
  for (const buffer of dirty) {
    if ((await isNewerOnDisk(buffer)) && !(await mayOverwrite(buffer))) return false
    if (!(await saveBuffer(buffer.id))) return false
  }
  return true
}

async function isNewerOnDisk({ filePath, mtime }: Buffer): Promise<boolean> {
  if (!filePath) return false
  const disk = await window.api.file.stat(filePath)
  // Gone counts too: saving would bring back a file someone removed.
  return !disk.exists || disk.mtime > mtime
}

function mayOverwrite({ title }: Buffer): Promise<boolean> {
  return window.api.dialog.confirm(
    `${title} changed on disk after you opened it`,
    'It also has unsaved edits here. Overwrite the version on disk with yours and send, or cancel and look at both first?',
    'Overwrite and send'
  )
}
