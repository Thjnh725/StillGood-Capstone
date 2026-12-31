import { parsePickupCode } from '../src/features/pickup/pickupCode';

describe('Pickup credentials', () => {
  it('accepts typed codes regardless of casing and whitespace', () => {
    expect(parsePickupCode('  a1b2c3  ')).toEqual({ maXacNhan: 'A1B2C3' });
  });
  it('separates the confirmation code from a scanned QR payload', () => {
    expect(parsePickupCode('stillgood:pickup:42:a1b2c3')).toEqual({
      maDonHang: 42, maXacNhan: 'A1B2C3', qrPayload: 'stillgood:pickup:42:A1B2C3',
    });
  });
  it('keeps existing 20-character pickup codes working', () => {
    const code = 'A1B2C3D4E5F60718293A';
    expect(parsePickupCode(code).maXacNhan).toBe(code);
    expect(parsePickupCode(`stillgood:pickup:42:${code}`).maXacNhan).toBe(code);
  });
  it.each(['', '123', 'A1B2C34', 'https://example.com', 'stillgood:pickup:0:A1B2C3',
    'stillgood:pickup:2147483648:A1B2C3', 'other:pickup:42:A1B2C3', 'stillgood:pickup:42:A1B2C3:extra'])('rejects invalid credential %s', (value) => {
    expect(() => parsePickupCode(value)).toThrow();
  });
});

