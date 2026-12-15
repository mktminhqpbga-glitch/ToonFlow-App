import { locale, translate } from "@toonflow/i18n/vue";
import vietnamese from "../i18n/vi.json";
import { getAssetDisplayName } from "./assetLocale";
import type { SceneObject } from "./sceneDocument";

const nameParts = new Map<string, [string, string][]>();
const displayNames = new Map<string, string>();
for (const [source, target] of Object.entries(vietnamese)) {
  if (!/\p{Script=Han}/u.test(source) || /[{}\n]/.test(source) || /\p{Script=Han}/u.test(target)) continue;
  const parts = nameParts.get(source[0]!) ?? [];
  parts.push([source, target]);
  nameParts.set(source[0]!, parts);
}
for (const parts of nameParts.values()) parts.sort((left, right) => right[0].length - left[0].length);

/** Presentation only: stored names and IDs remain stable for scene tools and old projects. */
export function getSceneDisplayName(value: string): string {
  const direct = translate(value);
  if (direct !== value || locale.value !== "vi" || !/\p{Script=Han}/u.test(value)) return direct;
  const cached = displayNames.get(value);
  if (cached !== undefined) return cached;
  const memo = new Map<number, string | undefined>();
  function parse(index: number): string | undefined {
    if (index === value.length) return "";
    if (memo.has(index)) return memo.get(index);
    // Longest complete dictionary match wins; unrecognized user text is left intact.
    for (const [source, target] of nameParts.get(value[index]!) ?? []) {
      if (!value.startsWith(source, index)) continue;
      const rest = parse(index + source.length);
      if (rest !== undefined) { const result = `${target} ${rest}`.trim(); memo.set(index, result); return result; }
    }
    const plain = /^[^\p{Script=Han}]+/u.exec(value.slice(index))?.[0];
    const rest = plain ? parse(index + plain.length) : undefined;
    const result = rest === undefined ? undefined : `${plain}${rest}`;
    memo.set(index, result);
    return result;
  }
  const result = value.length > 500 ? value : parse(0)?.replace(/\s+([·,.;:!?）)])/g, "$1").replace(/([（(])\s+/g, "$1").trim() || value;
  if (displayNames.size >= 2000) displayNames.delete(displayNames.keys().next().value!);
  displayNames.set(value, result);
  return result;
}

export function getSceneObjectDisplayName(object: SceneObject): string {
  const source = object.asset.name;
  const assetName = getAssetDisplayName(object.asset, true);
  const index = source ? object.name.indexOf(source) : -1;
  if (index < 0 || assetName === source) return getSceneDisplayName(object.name);
  return [getSceneDisplayName(object.name.slice(0, index)), assetName, getSceneDisplayName(object.name.slice(index + source.length))].filter(Boolean).join(" ");
}
