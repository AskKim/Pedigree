/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import {
  appendMemoTemplate,
  buildPinnedMemoExcerpt,
  loadMemoPinPreference,
  MEMO_PIN_STORAGE_PREFIX,
  MEMO_STARTER_TEMPLATES,
  saveMemoPinPreference,
  type MemoPinStorageAdapter,
} from '../memoTemplates';
import { parseMemoBlocks } from '../speciesMemo';

function createMemoryStorage(): MemoPinStorageAdapter & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

describe('memoTemplates (WO-12)', () => {
  it('ships the four starter templates in plain text / checklist syntax', () => {
    expect(MEMO_STARTER_TEMPLATES.map((t) => t.id)).toEqual([
      'feed-ratio',
      'vet-contacts',
      'show-numbers',
      'barn-checklist',
    ]);
    for (const template of MEMO_STARTER_TEMPLATES) {
      expect(template.body).not.toMatch(/<[^>]+>/);
    }
    const checklist = MEMO_STARTER_TEMPLATES.find((t) => t.id === 'barn-checklist');
    expect(checklist?.body).toContain('- [ ] ');
  });

  it('appends template below a blank line without overwriting existing text', () => {
    const existing = 'Keep feed scoop dry.';
    const res = appendMemoTemplate(existing, '## Notes\n- Check water', 500);
    expect(res.truncated).toBe(false);
    expect(res.nextText).toBe('Keep feed scoop dry.\n\n## Notes\n- Check water');
  });

  it('truncates only the inserted template at maxChars and preserves existing text', () => {
    const existing = 'Existing important note.';
    const template = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const maxChars = existing.length + 2 + 5;
    const res = appendMemoTemplate(existing, template, maxChars);
    expect(res.truncated).toBe(true);
    expect(res.nextText.startsWith(existing)).toBe(true);
    expect(res.nextText).toBe(`${existing}\n\nABCDE`);
    expect(res.nextText.length).toBeLessThanOrEqual(maxChars);
  });

  it('returns truncated true without touching existing text when memo is already full', () => {
    const existing = '1234567890';
    const res = appendMemoTemplate(existing, 'New template', 10);
    expect(res.truncated).toBe(true);
    expect(res.nextText).toBe(existing);
  });

  it('does not split emoji surrogate pairs when truncating', () => {
    const res = appendMemoTemplate('Hi', '🐇🐐🐑', 7);
    expect(res.truncated).toBe(true);
    expect(res.nextText).toBe('Hi\n\n🐇');
  });

  it('returns empty string for whitespace-only memos when building pinned excerpt', () => {
    expect(buildPinnedMemoExcerpt('')).toBe('');
    expect(buildPinnedMemoExcerpt('   \n\t\n  ')).toBe('');
  });

  it('limits pinned excerpt to 5 lines and 320 chars', () => {
    const lines = ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7'].join('\n');
    const excerpt = buildPinnedMemoExcerpt(lines, 5, 320);
    expect(excerpt.split('\n')).toHaveLength(5);
    expect(excerpt).toContain('L5…');
    expect(excerpt).not.toContain('L6');

    const longLine = 'A'.repeat(400);
    const capped = buildPinnedMemoExcerpt(longLine, 5, 320);
    expect(capped.length).toBeLessThanOrEqual(320);
    expect(capped.endsWith('…')).toBe(true);
  });

  it('keeps markup input as literal plain text when parsed via parseMemoBlocks', () => {
    const xssInput = '<script>alert(1)</script>\n<img src=x onerror=alert(2)>';
    const excerpt = buildPinnedMemoExcerpt(xssInput);
    const blocks = parseMemoBlocks(excerpt);
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({
      type: 'paragraph',
      tokens: [{ type: 'text', text: '<script>alert(1)</script>' }],
    });
    expect(blocks[1]).toMatchObject({
      type: 'paragraph',
      tokens: [{ type: 'text', text: '<img src=x onerror=alert(2)>' }],
    });
  });

  it('isolates pin preference per species and tolerates throwing storage', () => {
    const storage = createMemoryStorage();
    expect(saveMemoPinPreference('Rabbit', true, storage)).toBe(true);
    expect(storage.data.get(`${MEMO_PIN_STORAGE_PREFIX}rabbit`)).toBe('true');
    expect(loadMemoPinPreference('Rabbit', storage)).toBe(true);
    expect(loadMemoPinPreference('rabbit', storage)).toBe(true);
    expect(loadMemoPinPreference('Goat', storage)).toBe(false);

    const brokenStorage: MemoPinStorageAdapter = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadMemoPinPreference('Rabbit', brokenStorage)).toBe(false);
    expect(saveMemoPinPreference('Rabbit', true, brokenStorage)).toBe(false);
  });
});
