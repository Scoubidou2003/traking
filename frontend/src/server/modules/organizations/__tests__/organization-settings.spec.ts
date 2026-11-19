import {
  DEFAULT_ORGANIZATION_SETTINGS,
  missingProofs,
  resolveOrganizationSettings,
} from '@/server/modules/organizations/organization-settings';
import { sniffImage } from '@/server/modules/proofs/file-signature.util';

describe('organization settings', () => {
  it('falls back to defaults for missing or invalid values', () => {
    expect(resolveOrganizationSettings(null)).toEqual(DEFAULT_ORGANIZATION_SETTINGS);
    expect(
      resolveOrganizationSettings({
        proofPolicy: 'WHATEVER',
        locationRetentionDays: 9999,
        trackingPrefix: 'x',
      }),
    ).toEqual(DEFAULT_ORGANIZATION_SETTINGS);
  });

  it('keeps valid overrides', () => {
    const s = resolveOrganizationSettings({
      proofPolicy: 'PHOTO',
      notifications: { sms: true },
      locationRetentionDays: 7,
    });
    expect(s.proofPolicy).toBe('PHOTO');
    expect(s.notifications).toEqual({ email: true, sms: true });
    expect(s.locationRetentionDays).toBe(7);
  });

  it.each([
    ['NONE', false, false, []],
    ['SIGNATURE', false, true, ['signature']],
    ['PHOTO', true, false, ['photo']],
    ['SIGNATURE_OR_PHOTO', false, false, ['signatureOrPhoto']],
    ['SIGNATURE_OR_PHOTO', false, true, []],
    ['SIGNATURE_AND_PHOTO', true, false, ['photo']],
    ['SIGNATURE_AND_PHOTO', false, false, ['signature', 'photo']],
  ] as const)('%s with signature=%s photo=%s misses %j', (policy, signature, photo, expected) => {
    expect(missingProofs(policy, { signature, photo })).toEqual(expected);
  });
});

describe('image sniffing', () => {
  it('recognises real headers and ignores declared types', () => {
    const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
    const jpeg = Buffer.from('ffd8ffe000104a4649460001', 'hex');
    const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 ')]);
    expect(sniffImage(png)).toBe('png');
    expect(sniffImage(jpeg)).toBe('jpeg');
    expect(sniffImage(webp)).toBe('webp');
    expect(sniffImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
    expect(sniffImage(Buffer.from('GIF89a......'))).toBeNull();
  });
});
