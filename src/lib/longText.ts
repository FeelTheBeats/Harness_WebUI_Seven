// Long composer text is converted to a markdown file attachment so it does not
// blow the prompt budget.

const encoder = new TextEncoder();

export const LONG_TEXT_LIMIT = 4096;

export function isLongText(text: string): boolean {
  return encoder.encode(text).length > LONG_TEXT_LIMIT;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function fileNameFor(date: Date): string {
  const y = date.getFullYear();
  const mo = pad2(date.getMonth() + 1);
  const d = pad2(date.getDate());
  const h = pad2(date.getHours());
  const mi = pad2(date.getMinutes());
  const s = pad2(date.getSeconds());
  return `message-${y}-${mo}-${d}-${h}${mi}${s}.md`;
}

export async function longTextToAttachment(
  text: string,
): Promise<{ name: string; mime: string; uri: string }> {
  const name = fileNameFor(new Date());
  const bytes = encoder.encode(text);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  const base64 = btoa(binary);
  return {
    name,
    mime: 'text/markdown',
    uri: `data:text/markdown;base64,${base64}`,
  };
}
