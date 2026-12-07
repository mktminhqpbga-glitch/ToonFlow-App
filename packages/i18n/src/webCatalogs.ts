import en from "./locales/en.json";
import vi from "./locales/vi.json";

// ACT: MacFlow Web 的语言选择只支持这两种译文和简体中文原文。
export const catalogs: Readonly<Partial<Record<string, Record<string, string>>>> = { en, vi };
