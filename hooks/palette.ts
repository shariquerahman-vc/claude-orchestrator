import type { RoleKey } from './roles'

/** Whether the terminal draws on a dark or a light background. */
export type Scheme = 'dark' | 'light'

/** How the team view draws: on which background, in colour or not, in Unicode or ASCII. */
export type Look = {
  readonly scheme: Scheme
  readonly isColorless: boolean
  readonly isAscii: boolean
}

/** The colours the team view paints with. Undefined paints none, as NO_COLOR asks. */
export type Palette = {
  readonly text?: string
  readonly dim?: string
  readonly done?: string
  readonly running?: string
  readonly failed?: string
  readonly pending?: string
  readonly needs?: string
  readonly maestro?: string
  readonly roles: Readonly<Record<string, string | undefined>>
}

export const DEFAULT_LOOK: Look = { scheme: 'dark', isColorless: false, isAscii: false }

/** Each role's own colour: bright on a dark terminal, deep on a light one; 4.5:1 or more on each. */
const ROLE_COLORS: Readonly<Record<Scheme, Readonly<Record<RoleKey, string>>>> = {
  dark: {
    'product-expert': '#C4A7FF',
    'solutions-architect': '#7AB8FF',
    cto: '#FFC857',
    'frontend-engineer': '#4FD8C4',
    'backend-engineer': '#FF9B6A',
    'qa-engineer': '#B5E36B',
    'code-reviewer': '#F38BA8',
  },
  light: {
    'product-expert': '#6D3FD1',
    'solutions-architect': '#1F63C4',
    cto: '#8A5A00',
    'frontend-engineer': '#00756A',
    'backend-engineer': '#B44A12',
    'qa-engineer': '#4D7A0E',
    'code-reviewer': '#B4245D',
  },
}

/** Maestro's pink, apart from every role and from Claude Code's own orange mascot. */
const MAESTRO_COLORS: Readonly<Record<Scheme, string>> = { dark: '#FF7AC6', light: '#B3227A' }

/**
 * The palette for a look. States and neutrals are the engine's theme keys, so
 * they follow the person's theme; the roles and Maestro are fixed per scheme.
 */
export function paletteFor(look: Look): Palette {
  if (look.isColorless) {
    return { roles: {} }
  }

  return {
    text: 'text',
    dim: 'subtle',
    done: 'success',
    running: 'warning',
    failed: 'error',
    pending: 'inactive',
    needs: 'permission',
    maestro: MAESTRO_COLORS[look.scheme],
    roles: ROLE_COLORS[look.scheme],
  }
}

const LIGHT_BACKGROUNDS: ReadonlySet<string> = new Set(['7', '15'])

/**
 * Dark or light: Claude Code's `theme` setting when it names one, else the
 * terminal's `COLORFGBG` (`0;15` is dark text on white), else dark.
 */
export function schemeOf(theme: unknown, colorFgBg: string | undefined): Scheme {
  if (typeof theme === 'string') {
    if (theme.includes('light')) {
      return 'light'
    }

    if (theme.includes('dark')) {
      return 'dark'
    }
  }

  const background = colorFgBg?.split(';').at(-1)?.trim()

  return background !== undefined && LIGHT_BACKGROUNDS.has(background) ? 'light' : 'dark'
}

/** NO_COLOR, set to anything but empty, asks for no colour at all (no-color.org). */
export function isColorlessOf(noColor: string | undefined): boolean {
  return noColor !== undefined && noColor !== ''
}

/** A locale that names an encoding other than UTF-8 gets the ASCII Maestro. */
export function isAsciiOf(locale: string | undefined): boolean {
  return locale !== undefined && locale !== '' && !/utf-?8/i.test(locale)
}
