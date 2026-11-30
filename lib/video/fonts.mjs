/** Lettertypen die de preview (CSS) en de render (fontfile of fontconfig) delen. */

export const TEXT_FONTS = [
  { family: 'Arial', css: 'Arial, Helvetica, sans-serif' },
  { family: 'Georgia', css: 'Georgia, serif' },
  { family: 'Times New Roman', css: '"Times New Roman", Times, serif' },
  { family: 'Courier New', css: '"Courier New", Courier, monospace' },
  { family: 'Verdana', css: 'Verdana, Geneva, sans-serif' },
  { family: 'Segoe UI', css: '"Segoe UI", sans-serif' },
];

/** Bestandsnamen per familie. De render zoekt die in de systeemmappen. */
export const FONT_FILES = {
  Arial: ['arial.ttf', 'Arial.ttf', 'LiberationSans-Regular.ttf', 'DejaVuSans.ttf'],
  Georgia: ['georgia.ttf', 'Georgia.ttf', 'LiberationSerif-Regular.ttf'],
  'Times New Roman': ['times.ttf', 'timesnr.ttf', 'TimesNewRoman.ttf', 'LiberationSerif-Regular.ttf'],
  'Courier New': ['cour.ttf', 'Courier New.ttf', 'LiberationMono-Regular.ttf'],
  Verdana: ['verdana.ttf', 'Verdana.ttf', 'DejaVuSans.ttf'],
  'Segoe UI': ['segoeui.ttf'],
};

export const FONT_DIRS = [
  'C:\\Windows\\Fonts',
  '/usr/share/fonts/truetype/dejavu',
  '/usr/share/fonts/truetype/liberation',
  '/usr/share/fonts/truetype/liberation2',
  '/usr/share/fonts/truetype/msttcorefonts',
  '/Library/Fonts',
  '/System/Library/Fonts/Supplemental',
];

export function fontCss(family) {
  const known = TEXT_FONTS.find((item) => item.family === family);
  if (known) return known.css;
  const safe = String(family || 'Arial').replace(/["<>]/g, '');
  return `"${safe}", sans-serif`;
}
