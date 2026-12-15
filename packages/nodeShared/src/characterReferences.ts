import { inject, type Ref } from "vue";
import type { StudioReference } from "./studioContext";

export const characterDirectory = "assets/characterLibrary";

export type CharacterRecord = { id: string; name: string; images: StudioReference[] };

export type CharacterLibrary = {
  directory: Readonly<Ref<string>>;
  records: Readonly<Ref<CharacterRecord[]>>;
  loading: Readonly<Ref<boolean>>;
  error: Readonly<Ref<string>>;
  previews: ReadonlyMap<string, string>;
  load: (refresh?: boolean) => Promise<void>;
  preview: (image: Pick<StudioReference, "path" | "mimeType">) => Promise<void>;
  pick: () => Promise<StudioReference | undefined>;
  save: (images: StudioReference[], name?: string) => void;
};

export function useCharacterLibrary() {
  return inject<CharacterLibrary | undefined>("characterLibrary", undefined);
}

export function isCharacterImage(path: string) {
  return path.startsWith(characterDirectory + "/");
}
