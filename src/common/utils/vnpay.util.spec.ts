import { ConfigService } from '@nestjs/config';
import { DataSource, Repository } from 'typeorm';
import { Order } from '../../modules/orders/entities/order.entity';
import { OrderStateTransitionGuard } from '../../modules/orders/services/order-state-transition.guard';
import { PaymentsService } from '../../modules/payments/payments.service';
import {
  buildMockVnpayIpnParams,
  formatVnpayDateGmt7,
  normalizeVnpayIpAddr,
  signVnpayParams,
} from './vnpay.util';

describe('vnpay.util', () => {
  describe('formatVnpayDateGmt7', () => {
    it('formats UTC dates in Asia/Ho_Chi_Minh (GMT+7) including day/month/year rollover', () => {
      expect(formatVnpayDateGmt7(new Date('2026-12-31T17:05:09.000Z'))).toBe('20270101000509');
      expect(formatVnpayDateGmt7(new Date('2026-06-15T03:00:00.000Z'))).toBe('20260615100000');
    });
  });

  describe('normalizeVnpayIpAddr', () => {
    it.each([
      ['203.0.113.5', '203.0.113.5'],
      ['::ffff:203.0.113.5', '203.0.113.5'],
      ['::FFFF:10.0.0.1', '10.0.0.1'],
      ['198.51.100.1, 10.0.0.1', '198.51.100.1'],
      ['::1', '127.0.0.1'],
      ['999.1.1.1', '127.0.0.1'],
      ['   ', '127.0.0.1'],
      [undefined, '127.0.0.1'],
    ])('normalizes %s -> %s', (input, expected) => {
      expect(normalizeVnpayIpAddr(input)).toBe(expected);
    });
  });

  describe('buildMockVnpayIpnParams & signVnpayParams', () => {
    const hashSecret = 'test-vnpay-hash-secret';
    const paymentsService = new PaymentsService(
      {} as Repository<Order>,
      {} as DataSource,
      {
        getOrThrow: jest.fn(() => hashSecret),
      } as unknown as ConfigService,
      new OrderStateTransitionGuard(),
    );

    it.each(['success', 'fail'] as const)(
      'produces a %s mock IPN payload accepted by PaymentsService.verifyVnpaySignature',
      (mode) => {
        const params = buildMockVnpayIpnParams({
          tmnCode: 'DEMO_TMN_CODE',
          orderId: 'order-uuid-1',
          vnpTxnRef: '11111111222243338444555555555555',
          totalAmount: 250_000,
          mode,
          now: new Date('2026-12-21T10:00:00.000Z'),
          transactionNo: mode === 'success' ? '12345678' : '0',
        });

        const { secureHash } = signVnpayParams(params, hashSecret);

        expect(params.vnp_ResponseCode).toBe(mode === 'success' ? '00' : '24');
        expect(params.vnp_TransactionStatus).toBe(mode === 'success' ? '00' : '02');
        expect(
          paymentsService.verifyVnpaySignature({
            ...params,
            vnp_SecureHash: secureHash,
          }),
        ).toBe(true);
      },
    );
  });
});
