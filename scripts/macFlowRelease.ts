export function parseMacFlowRelease(raw: string) {
  const value = JSON.parse(raw);
  if (!value || typeof value.version !== "string" || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value.version)
    || typeof value.notes !== "string" || value.notes.length > 10000) throw new Error("Thông tin phiên bản MacFlow không hợp lệ.");
  return { version: value.version as string, notes: value.notes as string };
}
export function isNewerMacFlowRelease(current: string, latest: string) {
  const a = current.split(".").map(Number), b = latest.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return b[i]! > a[i]!;
  return false;
}
