// Home directory defaults to a valid readable path and is upgraded from the
// dev server's /__seven__/service-auth response when the local user's home is
// known. Never hardcode a nonexistent path: `~` and the initial pane
// directory would otherwise trigger 500s from /api/fs/list on first launch.
export const FALLBACK_HOME_DIRECTORY = '/'

let homeDirectory = FALLBACK_HOME_DIRECTORY

export function getHomeDirectory(): string {
  return homeDirectory
}

export function setHomeDirectory(directory: string): void {
  if (!directory || !directory.startsWith('/')) return
  homeDirectory = normalizeAbsolutePath(directory)
}

/**
 * Normalize an absolute path lexically: collapse duplicate slashes and
 * `.`/`..` segments (never going above root), and strip any trailing
 * slash (except for root `/` itself). A non-absolute input is treated
 * as relative to root by prepending `/`. Empty input yields `/`.
 */
export function normalizeAbsolutePath(path: string): string {
  if (!path) return '/'
  const absolute = path.startsWith('/') ? path : `/${path}`
  const segments: string[] = []
  for (const segment of absolute.split('/')) {
    if (segment === '' || segment === '.') continue
    if (segment === '..') {
      segments.pop()
      continue
    }
    segments.push(segment)
  }
  return `/${segments.join('/')}`
}

export function resolveDirectoryInput(
  input: string,
  currentDirectory: string,
): string | null {
  const trimmed = input.trim()
  if (trimmed === '') return null
  const home = getHomeDirectory()
  if (trimmed === '~') return home
  if (trimmed.startsWith('~/')) {
    return normalizeAbsolutePath(home + trimmed.slice(1))
  }
  if (trimmed.startsWith('/')) return normalizeAbsolutePath(trimmed)
  // Relative inputs (including `.`) resolve against currentDirectory;
  // normalization collapses `.`/`..` segments lexically.
  return normalizeAbsolutePath(`${currentDirectory}/${trimmed}`)
}

export function parseCdCommand(
  input: string,
  currentDirectory: string,
  previousDirectory: string | null,
): string | null {
  const trimmed = input.trim()
  const home = getHomeDirectory()
  if (trimmed === 'cd') return home
  if (!trimmed.startsWith('cd')) return null
  const next = trimmed[2]
  if (next === undefined || !/\s/.test(next)) return null

  let rest = trimmed.slice(2).trim()
  if (rest === '') return home

  // Strip one matching pair of surrounding single/double quotes.
  if (rest.length >= 2) {
    const first = rest[0]
    const last = rest[rest.length - 1]
    if ((first === '"' || first === "'") && last === first) {
      rest = rest.slice(1, -1)
    }
  }

  if (rest.trim() === '-') {
    return normalizeAbsolutePath(previousDirectory ?? currentDirectory)
  }
  return resolveDirectoryInput(rest, currentDirectory)
}

export function parentDirectory(dir: string): string {
  const normalized = normalizeAbsolutePath(dir)
  if (normalized === '/') return '/'
  const idx = normalized.lastIndexOf('/')
  return idx <= 0 ? '/' : normalized.slice(0, idx)
}

export function directoryBaseName(dir: string): string {
  const normalized = normalizeAbsolutePath(dir)
  if (normalized === '/') return '/'
  return normalized.slice(normalized.lastIndexOf('/') + 1)
}
