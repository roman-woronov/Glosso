import { THEMES } from './settings.js'

export const SERIF = `'Iowan Old Style', 'Palatino Linotype', Palatino, 'Noto Serif', Georgia, serif`

/** Injected into every page of the book. */
export function bookStyle({ theme, textSize }) {
  const { page, ink } = THEMES[theme]
  return `
    html { font-size: ${textSize}% !important; background: ${page} !important; color: ${ink} !important;
      -webkit-text-size-adjust: none; text-size-adjust: none; -webkit-tap-highlight-color: transparent; }
    body { background: transparent !important; color: inherit !important; font-family: ${SERIF}; }
    body *:not(a, img, svg, svg *) { color: inherit !important; background-color: transparent !important; }
    a:any-link { color: inherit; }
    p, li, blockquote, dd { line-height: 1.6; hyphens: auto; -webkit-hyphens: auto; }
    ::highlight(glosso-word) { background-color: #c8281e; color: #fff; }
  `
}
