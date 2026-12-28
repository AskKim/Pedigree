/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The appearance and custom color studio panel: light/dark preview, warm-theme presets, display options, the per-role colour pickers and the reset control.
 * PART 2 — FOR AI / DEVELOPERS: IMP-597; the bindings slice this panel reads is its props type.
 */

import { CLASSES } from './settingsClasses';
import {
  Check,
  Moon,
  Palette,
  RotateCcw,
  Sun,
} from 'lucide-react';

import {
  TEXT_SCALE_PRESETS,
  type DisplayAccessibilityPrefs,
  type TextScalePreset,
} from '../../domain/displayPrefs';
import { lowContrastThemePairs, WARM_THEME_PRESETS } from '../../domain/themePalette';
import {
  DISPLAY_PREFS_CHANGE_EVENT,
  getScopedDisplayPrefsStorageKey,
  readDisplayPrefs,
  updateDisplayPrefs,
} from '../../storage/displayPrefsStorage';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { SettingsSyncBindings } from './useSettingsSyncBindings';
import { SettingsSectionFrame } from './SettingsSectionFrame';

type AppearanceSectionProps = Pick<
  SettingsSyncBindings,
  | 'activeColorValue'
  | 'baseId'
  | 'showShowBreederTerms'
  | 'setShowShowBreederTerms'
  | 'colorPickersForMode'
  | 'activeThemeName'
  | 'customColors'
  | 'handleApplyPreset'
  | 'handleColorPick'
  | 'handleResetColors'
  | 'isDark'
  | 'onUpdateSettings'
  | 'subunitOpen'
  | 'toggleSubunit'
>;

export function AppearanceSection(props: AppearanceSectionProps) {
  const { activeColorValue, activeThemeName, baseId, colorPickersForMode, customColors, handleApplyPreset, handleColorPick, handleResetColors, isDark, onUpdateSettings, setShowShowBreederTerms, showShowBreederTerms, subunitOpen, toggleSubunit } = props;
  const [displayPrefs, setDisplayPrefs] = useState<DisplayAccessibilityPrefs>(() => readDisplayPrefs());
  const [displayAnnouncement, setDisplayAnnouncement] = useState('');
  const [blockedThemeKey, setBlockedThemeKey] = useState<string | null>(null);
  const lastThemeActionRef = useRef<{ key: string; at: number } | null>(null);
  const themeBlockTimerRef = useRef<number | null>(null);
  const scaleRadioRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const sunlightToggleId = `${baseId}-barn-sunlight-toggle`;
  const calmToggleId = `${baseId}-calm-interface-toggle`;

  useEffect(() => {
    const syncFromStorage = () => {
      setDisplayPrefs(readDisplayPrefs());
    };
    const prefsKey = getScopedDisplayPrefsStorageKey();
    const handleStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === prefsKey) {
        syncFromStorage();
      }
    };
    window.addEventListener(DISPLAY_PREFS_CHANGE_EVENT, syncFromStorage);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(DISPLAY_PREFS_CHANGE_EVENT, syncFromStorage);
      window.removeEventListener('storage', handleStorage);
      if (themeBlockTimerRef.current !== null) {
        window.clearTimeout(themeBlockTimerRef.current);
      }
    };
  }, []);

  const runThemeAction = (key: string, fn: () => void) => {
    const now = Date.now();
    const last = lastThemeActionRef.current;
    if (last && last.key === key && now - last.at < 400) return;
    lastThemeActionRef.current = { key, at: now };
    setBlockedThemeKey(key);
    if (themeBlockTimerRef.current !== null) {
      window.clearTimeout(themeBlockTimerRef.current);
    }
    themeBlockTimerRef.current = window.setTimeout(() => {
      themeBlockTimerRef.current = null;
      setBlockedThemeKey((cur) => (cur === key ? null : cur));
    }, 400);
    fn();
  };

  const handleTextScaleSelect = (preset: TextScalePreset) => {
    if (displayPrefs.textScale === preset) return;
    runThemeAction(`textScale:${preset}`, () => {
      const next = updateDisplayPrefs({ textScale: preset });
      setDisplayPrefs(next);
      setDisplayAnnouncement(`Text size set to ${preset}%`);
    });
  };

  const handleTextScaleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (index + 1) % TEXT_SCALE_PRESETS.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = (index - 1 + TEXT_SCALE_PRESETS.length) % TEXT_SCALE_PRESETS.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = TEXT_SCALE_PRESETS.length - 1;
    }
    if (nextIndex === null) return;
    event.preventDefault();
    const nextPreset = TEXT_SCALE_PRESETS[nextIndex];
    handleTextScaleSelect(nextPreset);
    scaleRadioRefs.current[nextIndex]?.focus();
  };

  const handleToggleBarnSunlight = () => {
    runThemeAction('barnSunlight', () => {
      const nextValue = !displayPrefs.barnSunlight;
      const next = updateDisplayPrefs({ barnSunlight: nextValue });
      setDisplayPrefs(next);
      setDisplayAnnouncement(
        next.barnSunlight
          ? 'Barn Sunlight high-contrast mode on'
          : 'Barn Sunlight high-contrast mode off'
      );
    });
  };

  const handleToggleCalmInterface = () => {
    runThemeAction('calmInterface', () => {
      const nextValue = !displayPrefs.calmInterface;
      const next = updateDisplayPrefs({ calmInterface: nextValue });
      setDisplayPrefs(next);
      setDisplayAnnouncement(
        next.calmInterface
          ? 'Calm interface turned on'
          : 'Calm interface turned off'
      );
    });
  };

  return (
    <>
            <SettingsSectionFrame
              baseId={baseId}
              id="appearance"
              icon={Palette}
              title="Appearance & Custom Color Studio"
              meta={`${displayPrefs.barnSunlight ? 'Barn Sunlight' : isDark ? 'Dark' : 'Light'}${displayPrefs.calmInterface ? ' · Calm' : ''}`}
              description="Light & dark display modes, text size, Barn Sunlight high contrast, theme palette presets, and custom color pickers"
              open={subunitOpen.appearance}
              onToggle={() => toggleSubunit('appearance')}
            >
    <p role="status" aria-live="polite" className="sr-only">
      {displayAnnouncement}
    </p>

    {/* Text Size & Outdoor High Contrast */}
    <div className="space-y-4">
      <div>
        <span className={`block text-xs ${CLASSES.c} mb-1.5`}>
          Text Size
        </span>
        <div
          role="radiogroup"
          aria-label="Text size"
          className={`grid grid-cols-2 sm:grid-cols-4 gap-2 p-1 ${CLASSES.j} ${CLASSES.a}`}
        >
          {TEXT_SCALE_PRESETS.map((preset, index) => {
            const isSelected = displayPrefs.textScale === preset;
            return (
              <button
                key={preset}
                ref={(el) => {
                  scaleRadioRefs.current[index] = el;
                }}
                type="button"
                role="radio"
                aria-checked={isSelected}
                tabIndex={isSelected ? 0 : -1}
                aria-disabled={blockedThemeKey === `textScale:${preset}`}
                aria-busy={blockedThemeKey === `textScale:${preset}`}
                onClick={() => handleTextScaleSelect(preset)}
                onKeyDown={(event) => handleTextScaleKeyDown(event, index)}
                className={`min-h-11 min-w-11 px-3 py-2 rounded-xl text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)] aria-disabled:opacity-55 ${
                  isSelected
                    ? 'border-2 border-[var(--workspace-sage)] bg-[var(--workspace-sage-tint)] text-[var(--workspace-ink)] underline underline-offset-4'
                    : 'border border-transparent text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)]'
                }`}
              >
                {isSelected && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
                <span>{preset}%</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className={`p-3.5 ${CLASSES.j} ${CLASSES.a} space-y-2`}>
        <div className={`flex flex-wrap ${CLASSES.m} gap-3`}>
          <div className="min-w-0 flex-1 space-y-1">
            <label
              htmlFor={sunlightToggleId}
              className={`block text-xs ${CLASSES.c} cursor-pointer`}
            >
              Barn Sunlight (High Contrast)
            </label>
            <p className={CLASSES.b}>
              Bright paper, dark ink, and stronger borders for outdoors.
            </p>
          </div>
          <button
            id={sunlightToggleId}
            type="button"
            role="switch"
            aria-checked={displayPrefs.barnSunlight}
            aria-disabled={blockedThemeKey === 'barnSunlight'}
            aria-busy={blockedThemeKey === 'barnSunlight'}
            onClick={handleToggleBarnSunlight}
            className={`min-h-11 min-w-11 px-3.5 py-2 rounded-xl text-xs font-semibold shrink-0 inline-flex items-center justify-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)] aria-disabled:opacity-55 ${
              displayPrefs.barnSunlight
                ? 'border-2 border-[var(--workspace-sage)] bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] underline underline-offset-4'
                : 'border border-[var(--workspace-control-border)] bg-[var(--workspace-surface)] text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)]'
            }`}
          >
            {displayPrefs.barnSunlight && (
              <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{displayPrefs.barnSunlight ? 'On' : 'Off'}</span>
          </button>
        </div>
        {displayPrefs.barnSunlight && (
          <p className="text-[11px] font-medium text-[var(--workspace-muted)]">
            {isDark
              ? 'Dark mode and custom theme colors are paused while Barn Sunlight is on. Your saved choices are kept.'
              : 'Custom theme colors are paused while Barn Sunlight is on. Your saved colors are kept.'}
          </p>
        )}
      </div>

      <div className={`p-3.5 ${CLASSES.j} ${CLASSES.a} space-y-2`}>
        <div className={`flex flex-wrap ${CLASSES.m} gap-3`}>
          <div className="min-w-0 flex-1 space-y-1">
            <label
              htmlFor={calmToggleId}
              className={`block text-xs ${CLASSES.c} cursor-pointer`}
            >
              Calm Interface (Reduce Motion &amp; Stronger Focus)
            </label>
            <p className={CLASSES.b}>
              Turns off animations and thickens focus rings. Also respects your phone&apos;s Reduce Motion setting.
            </p>
          </div>
          <button
            id={calmToggleId}
            type="button"
            role="switch"
            aria-checked={displayPrefs.calmInterface}
            aria-disabled={blockedThemeKey === 'calmInterface'}
            aria-busy={blockedThemeKey === 'calmInterface'}
            onClick={handleToggleCalmInterface}
            className={`min-h-11 min-w-11 px-3.5 py-2 rounded-xl text-xs font-semibold shrink-0 inline-flex items-center justify-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)] aria-disabled:opacity-55 ${
              displayPrefs.calmInterface
                ? 'border-2 border-[var(--workspace-sage)] bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] underline underline-offset-4'
                : 'border border-[var(--workspace-control-border)] bg-[var(--workspace-surface)] text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)]'
            }`}
          >
            {displayPrefs.calmInterface && (
              <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{displayPrefs.calmInterface ? 'On' : 'Off'}</span>
          </button>
        </div>
      </div>
    </div>

    {/* Theme Mode Toggle */}
    <div className={`${CLASSES.f} pt-4`}>
      <span className={`block text-xs ${CLASSES.c} mb-1.5`}>
        Display Mode
      </span>
      <div className={`grid grid-cols-1 sm:grid-cols-2 gap-2 p-1 ${CLASSES.j} ${CLASSES.a}`}>
        <button
          type="button"
          aria-pressed={!isDark}
          onClick={() => onUpdateSettings({ themeMode: 'light' })}
          className={`min-h-[44px] px-3.5 py-2 rounded-xl ${CLASSES.h} transition-colors ${CLASSES.g} justify-center gap-2 ${
            !isDark
              ? 'bg-[var(--workspace-accent-fill)] text-[var(--workspace-accent-on-fill)] shadow-2xs'
              : 'text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)]'
          }`}
        >
          <Sun className="w-4 h-4" aria-hidden="true" />
          <span>Warm Parchment Light</span>
        </button>

        <button
          type="button"
          aria-pressed={isDark}
          onClick={() => onUpdateSettings({ themeMode: 'dark' })}
          className={`min-h-[44px] px-3.5 py-2 rounded-xl ${CLASSES.h} transition-colors ${CLASSES.g} justify-center gap-2 ${
            isDark
              ? 'bg-[var(--workspace-accent-fill)] text-[var(--workspace-accent-on-fill)] shadow-2xs'
              : 'text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)]'
          }`}
        >
          <Moon className="w-4 h-4" aria-hidden="true" />
          <span>Original Woodland Dark</span>
        </button>
      </div>
    </div>

    {/* Palette Presets */}
    <div className="space-y-2">
      <div className={`flex ${CLASSES.m} gap-2`}>
        <span className={`text-xs ${CLASSES.c}`}>
          Theme Palette Presets
        </span>
        <button
          type="button"
          disabled={blockedThemeKey === 'reset'}
          aria-busy={blockedThemeKey === 'reset'}
          onClick={() => runThemeAction('reset', handleResetColors)}
          className={`min-h-[44px] ${CLASSES.E} hover:text-[var(--workspace-ink)] ${CLASSES.g} gap-1 transition-colors disabled:opacity-55`}
        >
          <RotateCcw className="w-3 h-3" aria-hidden="true" />
          <span>Reset Default</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {WARM_THEME_PRESETS.map((preset) => {
          const isActive = activeThemeName === preset.name;
          const pBg = isDark ? preset.colors.darkSurface : preset.colors.lightSurface;
          const pPrimary = isDark ? preset.colors.darkPrimary : preset.colors.lightPrimary;
          const pAccent = isDark ? preset.colors.darkAccent : preset.colors.lightAccent;
          const pMale = isDark ? preset.colors.darkMale : preset.colors.lightMale;

          return (
            <button
              key={preset.id}
              type="button"
              disabled={blockedThemeKey === `preset:${preset.id}`}
              aria-busy={blockedThemeKey === `preset:${preset.id}`}
              aria-pressed={isActive}
              onClick={() =>
                runThemeAction(`preset:${preset.id}`, () => handleApplyPreset(preset.colors))
              }
              className={`settings-theme-preset text-left p-3.5 ${CLASSES.j} ${CLASSES.a} hover:border-[var(--workspace-sage)] transition-colors space-y-1.5 disabled:opacity-55 ${
                isActive ? 'ring-2 ring-[var(--workspace-sage)]' : ''
              }`}
            >
              <div className={`flex items-start ${CLASSES.H}`}>
                <span className={`${CLASSES.h} min-w-0 break-words`}>{preset.name}</span>
                <span className="flex items-center gap-1 shrink-0" aria-hidden="true">
                  {[pBg, pPrimary, pAccent, pMale].map((hex, i) => (
                    <span
                      key={i}
                      style={{ backgroundColor: hex }}
                      className="w-3.5 h-3.5 rounded-full border border-black/20"
                    />
                  ))}
                </span>
              </div>
              <p className={CLASSES.b}>
                {preset.description}
              </p>
            </button>
          );
        })}
      </div>
    </div>

    {/* Display Options */}
    <div className={`${CLASSES.f} pt-4 space-y-2.5 text-xs`}>
      <div className={`text-xs ${CLASSES.c}`}>
        Display Options
      </div>
      <label className="flex items-center gap-2.5 cursor-pointer">
        <input
          type="checkbox"
          checked={showShowBreederTerms !== false}
          onChange={(e) => setShowShowBreederTerms(e.target.checked)}
        />
        <span className="text-[var(--workspace-ink)]">
          Show show-breeder terms (ARBA)
        </span>
      </label>
      <p className={CLASSES.b}>
        Off hides the inbreeding percentage, its band and the registration-blocker banner.
        The animal page still explains inbreeding in plain words.
      </p>
    </div>

    {/* Fine-Grained Custom Colors */}
    <div className={`${CLASSES.f} pt-4 space-y-3`}>
      <div className={`text-xs ${CLASSES.c}`}>
        Fine-Grained Color Controls ({isDark ? 'Dark Mode' : 'Light Mode'})
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {colorPickersForMode.map(({ key, label, hint }) => {
          const val = activeColorValue(key);
          return (
            <label
              key={key}
              className={`flex items-center gap-3 p-3 ${CLASSES.j} ${CLASSES.a} cursor-pointer hover:border-[var(--workspace-sage)] transition-colors`}
            >
              <input
                type="color"
                value={val}
                onChange={(e) => handleColorPick(key, e.target.value)}
                aria-label={label}
                style={{ colorScheme: isDark ? 'dark' : 'light' }}
                className={`w-11 h-11 rounded-xl ${CLASSES.a} bg-transparent cursor-pointer shrink-0 p-0.5 ${isDark ? 'ring-2 ring-[var(--workspace-muted)] ring-offset-2 ring-offset-[var(--workspace-canvas)]' : ''}`}
              />
              <div className="min-w-0 flex-1">
                <div className={`flex flex-wrap ${CLASSES.m} gap-x-1 gap-y-0.5`}>
                  <span className="text-xs font-medium truncate min-w-0">{label}</span>
                  <span className="text-[11px] font-mono text-[var(--workspace-muted)] shrink-0">
                    {val}
                  </span>
                </div>
                <div className="text-[10px] text-[var(--workspace-muted)] truncate">{hint}</div>
              </div>
            </label>
          );
        })}
      </div>
      {lowContrastThemePairs(customColors).length > 0 && (
        <p role="status" className="text-[11px] font-medium text-[var(--workspace-terracotta)]">
          Hard to read with these colours: {lowContrastThemePairs(customColors).join(', ')}.
          Darken the text colour or lighten the background until this note goes away.
        </p>
      )}
    </div>

            </SettingsSectionFrame>
    </>
  );
}
