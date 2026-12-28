import type { TextSelectionMenuConfig } from "react-native-enriched-markdown";

const SELECTION_MENU_BY_LOCALE: Record<string, TextSelectionMenuConfig> = {
  en: {
    copy: { label: "Copy" },
    copyAsMarkdown: { label: "Copy as Markdown" },
    copyImageUrl: {
      label: "Copy Image URL",
      pluralLabels: { one: "Copy Image URL", other: "Copy {count} Image URLs" },
    },
  },
  "zh-CN": {
    copy: { label: "复制" },
    copyAsMarkdown: { label: "复制为 Markdown" },
    copyImageUrl: {
      label: "复制图片链接",
      pluralLabels: { other: "复制 {count} 个图片链接" },
    },
  },
  ar: {
    copy: { label: "نسخ" },
    copyAsMarkdown: { label: "نسخ كـ Markdown" },
    copyImageUrl: {
      label: "نسخ رابط الصورة",
      pluralLabels: { other: "نسخ روابط {count} صور" },
    },
  },
  es: {
    copy: { label: "Copiar" },
    copyAsMarkdown: { label: "Copiar como Markdown" },
    copyImageUrl: {
      label: "Copiar URL de imagen",
      pluralLabels: { other: "Copiar {count} URL de imágenes" },
    },
  },
  fr: {
    copy: { label: "Copier" },
    copyAsMarkdown: { label: "Copier en Markdown" },
    copyImageUrl: {
      label: "Copier l'URL de l'image",
      pluralLabels: { other: "Copier {count} URL d'images" },
    },
  },
  ja: {
    copy: { label: "コピー" },
    copyAsMarkdown: { label: "Markdown としてコピー" },
    copyImageUrl: {
      label: "画像 URL をコピー",
      pluralLabels: { other: "{count} 件の画像 URL をコピー" },
    },
  },
  ko: {
    copy: { label: "복사" },
    copyAsMarkdown: { label: "Markdown으로 복사" },
    copyImageUrl: {
      label: "이미지 URL 복사",
      pluralLabels: { other: "이미지 URL {count}개 복사" },
    },
  },
  "pt-BR": {
    copy: { label: "Copiar" },
    copyAsMarkdown: { label: "Copiar como Markdown" },
    copyImageUrl: {
      label: "Copiar URL da imagem",
      pluralLabels: { other: "Copiar {count} URLs de imagens" },
    },
  },
  ru: {
    copy: { label: "Копировать" },
    copyAsMarkdown: { label: "Копировать как Markdown" },
    copyImageUrl: {
      label: "Копировать URL изображения",
      pluralLabels: { other: "Копировать {count} URL изображений" },
    },
  },
};

export function resolveMarkdownSelectionMenuConfig(language?: string): TextSelectionMenuConfig {
  if (!language) return SELECTION_MENU_BY_LOCALE.en;
  const exact = SELECTION_MENU_BY_LOCALE[language];
  if (exact) return exact;
  const normalized = language.toLowerCase().replace(/_/g, "-");
  if (normalized.startsWith("zh")) return SELECTION_MENU_BY_LOCALE["zh-CN"];
  if (normalized.startsWith("pt")) return SELECTION_MENU_BY_LOCALE["pt-BR"];
  const base = normalized.split("-")[0];
  return (base && SELECTION_MENU_BY_LOCALE[base]) || SELECTION_MENU_BY_LOCALE.en;
}
