export const HOME_DIRECTORY = '/root'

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
  if (trimmed === '~') return HOME_DIRECTORY
  if (trimmed.startsWith('~/')) {
    return normalizeAbsolutePath(HOME_DIRECTORY + trimmed.slice(1))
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
  if (trimmed === 'cd') return HOME_DIRECTORY
  if (!trimmed.startsWith('cd')) return null
  const next = trimmed[2]
  if (next === undefined || !/\s/.test(next)) return null

  let rest = trimmed.slice(2).trim()
  if (rest === '') return HOME_DIRECTORY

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
