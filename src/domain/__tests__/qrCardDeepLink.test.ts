import { describe, expect, it } from 'vitest';
import { MAX_QR_DEEP_LINK_LENGTH, parseAppQrDeepLink } from '../qrCardDeepLink';

describe('parseAppQrDeepLink', () => {
  const origin = 'https://pedigree.local';

  it('accepts valid animal deep links as query, bare route, and same-origin URL', () => {
    expect(parseAppQrDeepLink('?route=herd&species=Rabbit&animalId=a1', origin)).toEqual({
      kind: 'animal',
      animalId: 'a1',
      species: 'Rabbit',
    });
    expect(parseAppQrDeepLink('route=herd&animalId=a1', origin)).toEqual({
      kind: 'animal',
      animalId: 'a1',
    });
    expect(
      parseAppQrDeepLink(`${origin}/?route=herd&species=Rabbit&animalId=a1`, origin)
    ).toEqual({
      kind: 'animal',
      animalId: 'a1',
      species: 'Rabbit',
    });
  });

  it('accepts valid cage deep links using cageId', () => {
    expect(parseAppQrDeepLink('?route=dashboard&species=Rabbit&cageId=c1', origin)).toEqual({
      kind: 'cage',
      cageId: 'c1',
      species: 'Rabbit',
    });
    expect(parseAppQrDeepLink(`${origin}/?route=dashboard&cageId=c9`, origin)).toEqual({
      kind: 'cage',
      cageId: 'c9',
    });
  });

  it('rejects external origins, protocol-relative, dangerous schemes, credentials, and bare domains', () => {
    const badInputs = [
      'https://evil.example/?route=herd&animalId=a1',
      '//evil.example/?route=herd&animalId=a1',
      'javascript:alert(1)',
      'JAVASCRIPT:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)',
      'file:///etc/passwd',
      `${origin.replace('https://', 'https://user:pass@')}/?route=herd&animalId=a1`,
      'evil.com/?route=herd&animalId=a1',
      '/etc/passwd',
      '?route=dashboard&cageCode=c1',
      '?route=settings',
    ];
    for (const input of badInputs) {
      expect(parseAppQrDeepLink(input, origin).kind, `expected invalid for ${input}`).toBe(
        'invalid'
      );
    }
  });

  it('rejects empty, non-string, over-length, malformed percent, and control characters without throwing', () => {
    expect(parseAppQrDeepLink('', origin).kind).toBe('invalid');
    expect(parseAppQrDeepLink('   ', origin).kind).toBe('invalid');
    expect(parseAppQrDeepLink(null as unknown as string, origin).kind).toBe('invalid');
    expect(parseAppQrDeepLink(`?route=herd&animalId=${'a'.repeat(MAX_QR_DEEP_LINK_LENGTH)}`, origin).kind).toBe('invalid');
    expect(parseAppQrDeepLink('?route=herd&animalId=%E0%A4%A', origin).kind).toBe('invalid');
    expect(parseAppQrDeepLink('?route=herd&animalId=%ZZ', origin).kind).toBe('invalid');
    expect(parseAppQrDeepLink('?route=herd&animalId=a1\u0000', origin).kind).toBe('invalid');
    expect(parseAppQrDeepLink('?route=herd&animalId=a1\n', origin).kind).toBe('invalid');
    expect(parseAppQrDeepLink('?route=herd&animalId=a1%00', origin).kind).toBe('invalid');
    expect(parseAppQrDeepLink('?route=herd&animalId=a1%0a', origin).kind).toBe('invalid');
  });
});
