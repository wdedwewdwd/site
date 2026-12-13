// Keep the English title editable in catalogs and backups using the existing spec format.
export const ENGLISH_TITLE_LABEL = "عنوان انگلیسی";

type Spec = { label: string; value: string };

export function splitProductSpecs(raw: unknown) {
  const specs: Spec[] = [];
  let englishTitle = "";
  if (Array.isArray(raw)) {
    for (const entry of raw) {
      if (typeof entry?.label !== "string" || typeof entry.value !== "string") continue;
      if (entry.label.trim() === ENGLISH_TITLE_LABEL) {
        englishTitle = entry.value.trim();
      } else {
        specs.push({ label: entry.label, value: entry.value });
      }
    }
  }
  return { englishTitle, specs };
}
