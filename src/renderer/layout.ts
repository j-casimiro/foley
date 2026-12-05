import { KEYBOARD } from '../core/keyboard-layout';

/** Keys whose printed character depends on the user's keyboard layout. */
const LAYOUT_DEPENDENT = /^(Key[A-Z]|Digit\d|Backquote|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|Slash)$/;

interface KeyboardWithLayout {
  getLayoutMap?: () => Promise<Map<string, string>>;
}

/** Labels for every key; printable keys follow the user's actual layout where Chromium can tell us. */
export async function layoutLabels(): Promise<Map<string, string>> {
  const labels = new Map<string, string>(KEYBOARD.map((k) => [k.code, k.label]));
  try {
    const kb = (navigator as Navigator & { keyboard?: KeyboardWithLayout }).keyboard;
    const map = kb?.getLayoutMap ? await kb.getLayoutMap() : undefined;
    for (const k of KEYBOARD) {
      const v = LAYOUT_DEPENDENT.test(k.code) ? map?.get(k.code) : undefined;
      if (v) labels.set(k.code, v.toUpperCase());
    }
  } catch {
    /* keep the built-in labels */
  }
  return labels;
}
