// Conservative heuristic risk classification for pending permission requests.
// Runs over action + resources + message; safe reads return null.

import type { TranslationKey } from './i18n';

export interface PermissionRisk {
  level: 'high' | 'medium';
  hintKey: TranslationKey;
  reason: string;
}

const SAFE_READ = /^(read|readfile|read_file|grep|glob|list|listfiles|list_files|ls|cat|stat|view|search|find|inspect|websearch|webfetch|fetch|get|show)\b/i;

const PUSH = /\bgit\s+push\b|\bnpm\s+publish\b|\bpnpm\s+publish\b|\byarn\s+publish\b|\bdocker\s+push\b|\bpodman\s+push\b|\bhelm\s+push\b|\btwine\s+upload\b|\bcargo\s+publish\b/;

const SYSTEM_PATH = /(?:^|[\s"'=:(])\/(?:etc|usr|bin|sbin|lib|lib64|boot|proc|sys|dev|root|var|opt)(?:\/|\b)/;

const DESTRUCTIVE = /\b(rm|rmdir|unlink|shred|truncate|dd|mkfs(?:\.[a-z0-9]+)?|fdisk|parted|wipefs|blkdiscard)\b/;

const SYSTEM_COMMAND = /\b(systemctl|service|shutdown|reboot|halt|poweroff|mount|umount|killall|pkill|sudo|su)\b/;

const PACKAGE_MANAGER = /\b(apt|apt-get|yum|dnf|apk|pacman|zypper|brew|pip|pip3|gem)\s+(install|uninstall|remove|upgrade|update|add)\b|\bnpm\s+(install|i|uninstall|remove)\b/;

const CHMOD_SYSTEM = /\b(chmod|chown|chgrp|setfacl)\b/;

const REDIRECT = /(?:>>?|\btee\b)[^|;&]*\s\/(?:etc|usr|bin|sbin|lib|boot|proc|sys|dev|root|var|opt)\b/;

const SHELL_OR_WRITE = /(bash|shell|exec|run|command|terminal|script|spawn|process|write|edit|patch|create|update|move|rename|copy|delete|remove)/i;

function isRiskyPath(path: string): boolean {
  const trimmed = path.trim();
  if (!trimmed) return false;
  if (trimmed === '/' || trimmed === '~' || trimmed === '/*' || trimmed === '~/*') return true;
  if (SYSTEM_PATH.test(trimmed)) return true;
  return trimmed.includes('..');
}

export function classifyPermissionRisk(
  action: string,
  resources: string[],
  message?: string,
): PermissionRisk | null {
  const combined = [action, ...resources, message ?? ''].join(' ');
  const lower = combined.toLowerCase();

  if (SAFE_READ.test(action.trim())) return null;

  const push = PUSH.exec(lower);
  if (push) {
    return { level: 'high', hintKey: 'permission.riskPushHint', reason: `push/publish: ${push[0]}` };
  }

  const destructive = DESTRUCTIVE.exec(lower);
  if (destructive) {
    return {
      level: 'high',
      hintKey: 'permission.riskHighHint',
      reason: `destructive command: ${destructive[0]}`,
    };
  }

  if (CHMOD_SYSTEM.test(lower) && SYSTEM_PATH.test(lower)) {
    return {
      level: 'high',
      hintKey: 'permission.riskHighHint',
      reason: 'permission change on system path',
    };
  }

  if (REDIRECT.test(lower)) {
    return {
      level: 'high',
      hintKey: 'permission.riskHighHint',
      reason: 'write into system directory',
    };
  }

  const sysCmd = SYSTEM_COMMAND.exec(lower);
  if (sysCmd) {
    return {
      level: 'high',
      hintKey: 'permission.riskHighHint',
      reason: `system command: ${sysCmd[0]}`,
    };
  }

  const pkg = PACKAGE_MANAGER.exec(lower);
  if (pkg) {
    return {
      level: 'high',
      hintKey: 'permission.riskHighHint',
      reason: `package manager: ${pkg[0]}`,
    };
  }

  const riskyWrite = /(delete|remove|write|edit|patch|move|rename|truncate)/i.test(action);
  if (riskyWrite && resources.some(isRiskyPath)) {
    return {
      level: 'high',
      hintKey: 'permission.riskHighHint',
      reason: 'write/delete on sensitive path',
    };
  }

  if (SYSTEM_PATH.test(lower)) {
    return {
      level: 'high',
      hintKey: 'permission.riskHighHint',
      reason: 'touches system path',
    };
  }

  if (SHELL_OR_WRITE.test(action)) {
    return {
      level: 'medium',
      hintKey: 'permission.riskHighHint',
      reason: `shell/write action: ${action}`,
    };
  }

  return null;
}
