import { createHash, createHmac } from 'node:crypto';
import { hmacSha512Hex, sha256Hex } from './crypto.util';

describe('crypto.util (T-107, T-206)', () => {
  describe('sha256Hex', () => {
    it.each([
      { label: 'chuỗi rỗng', input: '' },
      { label: 'chuỗi ASCII thông thường', input: 'plantshop-refresh-token-v1' },
      { label: 'chuỗi UTF-8 tiếng Việt', input: 'Cây Monstera Deliciosa — 250.000đ' },
    ])('nên băm $label nhất quán ra hex 64 ký tự (NFR-005)', ({ input }) => {
      const expected = createHash('sha256').update(input).digest('hex');

      const result1 = sha256Hex(input);
      const result2 = sha256Hex(input);

      expect(result1).toBe(expected);
      expect(result1).toBe(result2);
      expect(result1).toMatch(/^[0-9a-f]{64}$/);
    });

    it('nên tạo hash khác nhau cho các chuỗi đầu vào khác nhau', () => {
      expect(sha256Hex('token-a')).not.toBe(sha256Hex('token-b'));
    });
  });

  describe('hmacSha512Hex', () => {
    it.each([
      {
        label: 'query string VNPay chuẩn',
        secret: 'VNPAY_SANDBOX_SECRET_KEY_123',
        data: 'vnp_Amount=25000000&vnp_Command=pay&vnp_CreateDate=20261214090000&vnp_CurrCode=VND&vnp_TxnRef=50000000000040008000000000000001',
      },
      {
        label: 'chuỗi rỗng',
        secret: 'secret',
        data: '',
      },
      {
        label: 'dữ liệu UTF-8 tiếng Việt',
        secret: 'secret-utf8',
        data: 'Thanh toán đơn hàng Cây Xanh',
      },
    ])(
      'nên ký HMAC-SHA512 cho $label ra chuỗi hex 128 ký tự đúng chuẩn VNPay (test-plan.md §2.4, BR-018)',
      ({ secret, data }) => {
        const expected = createHmac('sha512', secret).update(data, 'utf-8').digest('hex');

        const sig1 = hmacSha512Hex(secret, data);
        const sig2 = hmacSha512Hex(secret, data);

        expect(sig1).toBe(expected);
        expect(sig1).toBe(sig2);
        expect(sig1).toMatch(/^[0-9a-f]{128}$/);
      },
    );

    it('nên tạo chữ ký khác nhau khi secret hoặc dữ liệu bị thay đổi', () => {
      const data = 'vnp_Amount=25000000&vnp_TxnRef=abc';
      const baseSig = hmacSha512Hex('secret-1', data);

      expect(hmacSha512Hex('secret-2', data)).not.toBe(baseSig);
      expect(hmacSha512Hex('secret-1', `${data}0`)).not.toBe(baseSig);
    });
  });
});
