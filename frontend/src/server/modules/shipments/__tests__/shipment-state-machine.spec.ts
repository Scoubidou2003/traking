import { ShipmentStatus as S } from '@prisma/client';
import {
  availableTransitions,
  checkTransition,
  TERMINAL_STATUSES,
  TRANSITIONS,
} from '@/server/modules/shipments/shipment-state-machine';

describe('shipment state machine', () => {
  it('declares every status', () => {
    expect(Object.keys(TRANSITIONS).sort()).toEqual(Object.values(S).sort());
  });

  it('never leaves a terminal status', () => {
    for (const from of TERMINAL_STATUSES) {
      for (const to of Object.values(S)) {
        expect(checkTransition(from, to, 'SYSTEM', 'reason')).toMatchObject({ ok: false });
      }
    }
  });

  it('only reaches DELIVERED from OUT_FOR_DELIVERY, and only as SYSTEM (proof flow)', () => {
    const sources = Object.values(S).filter((from) => TRANSITIONS[from].includes(S.DELIVERED));
    expect(sources).toEqual([S.OUT_FOR_DELIVERY]);
    expect(checkTransition(S.OUT_FOR_DELIVERY, S.DELIVERED, 'OPS')).toEqual({
      ok: false,
      code: 'ACTOR_NOT_ALLOWED',
    });
    expect(checkTransition(S.OUT_FOR_DELIVERY, S.DELIVERED, 'COURIER')).toEqual({
      ok: false,
      code: 'ACTOR_NOT_ALLOWED',
    });
    expect(checkTransition(S.OUT_FOR_DELIVERY, S.DELIVERED, 'SYSTEM')).toEqual({ ok: true });
  });

  it('requires a reason for holds, failures and returns', () => {
    expect(checkTransition(S.AT_ORIGIN_HUB, S.ON_HOLD, 'OPS')).toEqual({
      ok: false,
      code: 'REASON_REQUIRED',
    });
    expect(checkTransition(S.AT_ORIGIN_HUB, S.ON_HOLD, 'OPS', '  ')).toEqual({
      ok: false,
      code: 'REASON_REQUIRED',
    });
    expect(checkTransition(S.AT_ORIGIN_HUB, S.ON_HOLD, 'OPS', 'Damaged')).toEqual({ ok: true });
    expect(checkTransition(S.OUT_FOR_DELIVERY, S.DELIVERY_FAILED, 'COURIER')).toEqual({
      ok: false,
      code: 'REASON_REQUIRED',
    });
  });

  it('rejects jumps and no-ops', () => {
    expect(checkTransition(S.CREATED, S.OUT_FOR_DELIVERY, 'SYSTEM')).toEqual({
      ok: false,
      code: 'NOT_ALLOWED',
    });
    expect(checkTransition(S.CREATED, S.CREATED, 'OPS')).toEqual({
      ok: false,
      code: 'SAME_STATUS',
    });
  });

  it('keeps couriers to field transitions', () => {
    expect(checkTransition(S.CREATED, S.PICKED_UP, 'COURIER')).toEqual({ ok: true });
    expect(checkTransition(S.PICKED_UP, S.AT_ORIGIN_HUB, 'COURIER')).toEqual({
      ok: false,
      code: 'ACTOR_NOT_ALLOWED',
    });
    expect(availableTransitions(S.OUT_FOR_DELIVERY, 'COURIER').sort()).toEqual(
      [S.DELIVERY_ATTEMPTED, S.DELIVERY_FAILED].sort(),
    );
  });

  it('never offers assignment or cancellation as a manual OPS move (dedicated endpoints)', () => {
    for (const from of Object.values(S)) {
      const targets = availableTransitions(from, 'OPS');
      expect(targets).not.toContain(S.ASSIGNED_TO_COURIER);
      expect(targets).not.toContain(S.CANCELLED);
      expect(targets).not.toContain(S.DELIVERED);
    }
  });
});
