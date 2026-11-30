export function fileBase(file: string): string {
  const parts = file.split(/[/\\]/);
  return parts[parts.length - 1] || file;
}

export function slugTitle(title: string): string {
  const value = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return value || 'video';
}

export function filesToMap(files: Iterable<File>): Map<string, File> {
  const map = new Map<string, File>();
  for (const file of files) {
    const relative = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
    const normalized = (relative || file.name).replace(/\\/g, '/');
    map.set(normalized, file);
    map.set(file.name, file);
  }
  return map;
}

export function findMedia(map: Map<string, File>, relative: string): File | undefined {
  const direct = map.get(relative) ?? map.get(relative.replace(/\\/g, '/'));
  if (direct) return direct;
  return map.get(fileBase(relative));
}

export function proxySrc(dir: string, file: string): string {
  const params = new URLSearchParams({ dir, file });
  return `/__video/media?${params.toString()}`;
}

interface Writable {
  write: (data: string) => Promise<void>;
  close: () => Promise<void>;
}

export interface ProjectFileHandle {
  getFile: () => Promise<File>;
  createWritable: () => Promise<Writable>;
  name?: string;
  queryPermission?: (descriptor: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (descriptor: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
}

interface PickerWindow extends Window {
  showOpenFilePicker: (options?: {
    multiple?: boolean;
    types?: { description?: string; accept: Record<string, string[]> }[];
  }) => Promise<ProjectFileHandle[]>;
  showSaveFilePicker: (options?: {
    suggestedName?: string;
    types?: { description?: string; accept: Record<string, string[]> }[];
  }) => Promise<ProjectFileHandle>;
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

function canPick(target: Window): target is PickerWindow {
  return 'showOpenFilePicker' in target && 'showSaveFilePicker' in target;
}

const PROJECT_TYPE = [{ description: 'Videoproject', accept: { 'application/json': ['.json'] } }];

export async function openProjectFile(): Promise<
  { text: string; handle: ProjectFileHandle; name: string } | 'cancel' | 'unsupported'
> {
  if (!canPick(window)) return 'unsupported';
  try {
    const [handle] = await window.showOpenFilePicker({ multiple: false, types: PROJECT_TYPE });
    if (!handle) return 'cancel';
    const file = await handle.getFile();
    return { text: await file.text(), handle, name: file.name };
  } catch (error) {
    if (isAbort(error)) return 'cancel';
    return 'unsupported';
  }
}

async function canWrite(handle: ProjectFileHandle): Promise<boolean> {
  if (!handle.queryPermission && !handle.requestPermission) return true;
  let perm = handle.queryPermission ? await handle.queryPermission({ mode: 'readwrite' }) : 'prompt';
  if (perm !== 'granted' && handle.requestPermission) {
    perm = await handle.requestPermission({ mode: 'readwrite' });
  }
  return perm === 'granted';
}

export async function writeProjectHandle(handle: ProjectFileHandle, json: string): Promise<'ok' | 'denied' | 'failed'> {
  try {
    if (!(await canWrite(handle))) return 'denied';
    const writable = await handle.createWritable();
    await writable.write(json);
    await writable.close();
    return 'ok';
  } catch (error) {
    if (isAbort(error)) return 'denied';
    return 'failed';
  }
}

export function downloadText(filename: string, contents: string, type = 'application/json'): void {
  const blob = new Blob([contents], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export async function saveProjectAs(
  json: string,
  suggestedName: string,
): Promise<
  { result: 'bestand'; handle: ProjectFileHandle; name: string } | { result: 'download' } | { result: 'cancel' }
> {
  if (canPick(window)) {
    try {
      const handle = await window.showSaveFilePicker({ suggestedName, types: PROJECT_TYPE });
      const writable = await handle.createWritable();
      await writable.write(json);
      await writable.close();
      const name = handle.name || suggestedName;
      return { result: 'bestand', handle, name };
    } catch (error) {
      if (isAbort(error)) return { result: 'cancel' };
    }
  }
  downloadText(suggestedName, json);
  return { result: 'download' };
}

interface DirectoryEntry {
  kind: 'file' | 'directory';
  getFile?: () => Promise<File>;
  entries?: () => AsyncIterable<[string, DirectoryEntry]>;
}

async function collectDirectory(dir: DirectoryEntry, prefix: string, depth: number, into: Map<string, File>): Promise<void> {
  if (!dir.entries || depth > 4) return;
  for await (const [name, handle] of dir.entries()) {
    const relative = prefix ? `${prefix}/${name}` : name;
    if (handle.kind === 'file' && handle.getFile) {
      const file = await handle.getFile();
      into.set(relative, file);
      into.set(name, file);
    } else if (handle.kind === 'directory') {
      await collectDirectory(handle, relative, depth + 1, into);
    }
  }
}

export async function pickDirectoryFiles(): Promise<Map<string, File> | 'cancel' | 'unsupported'> {
  const picker = (window as Window & { showDirectoryPicker?: () => Promise<DirectoryEntry> }).showDirectoryPicker;
  if (!picker) return 'unsupported';
  try {
    const dir = await picker();
    const map = new Map<string, File>();
    await collectDirectory(dir, '', 0, map);
    return map;
  } catch (error) {
    if (isAbort(error)) return 'cancel';
    return 'unsupported';
  }
}
