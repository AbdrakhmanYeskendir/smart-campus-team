import { describe, it, expect } from 'vitest';
import { evaluateRequest } from './availabilityRequest';
import { ROOMS } from '../data';
import type { Room } from '../types';

// Regression tests for #3: booking duration at the 0 / 120 / 121 minute boundaries.

const NOW = '08:00';
const CATALOG_NOW = '08:30'; // supplied current time used by the UI

function catalogRoom(id: string): Room {
  const room = ROOMS.find((r) => r.id === id);
  if (!room) throw new Error(`room ${id} not in ROOMS`);
  return room;
}

// Free room: no bookings, so only the duration rule can decide.
function freeRoom(): Room {
  return {
    id: 'd-001',
    name: 'D-001',
    building: 'Duration Lab',
    capacity: 10,
    equipment: [],
    blocked: false,
    bookings: [],
  };
}

function ask(room: Room, start: string, end: string, now: string = NOW) {
  return evaluateRequest(room, { start, end, now });
}

describe('duration boundaries (0 / 120 / 121 minutes)', () => {
  it('D01: 0 minutes (start == end) -> unavailable', () => {
    expect(ask(freeRoom(), '10:00', '10:00')).toEqual({
      status: 'unavailable',
      reason: 'Start time must be earlier than end time.',
    });
  });

  it('D02: exactly 120 minutes -> available', () => {
    expect(ask(freeRoom(), '10:00', '12:00')).toEqual({ status: 'available' });
  });

  it('D03: 121 minutes -> unavailable, names length and latest valid end', () => {
    expect(ask(freeRoom(), '10:00', '12:01')).toEqual({
      status: 'unavailable',
      reason:
        'This booking is 121 minutes long; the maximum is 120 minutes. Choose an end time no later than 12:00.',
    });
  });

  it('D04: near midnight 21:00-23:59 -> latest end 23:00 (never past 24:00)', () => {
    expect(ask(freeRoom(), '21:00', '23:59')).toEqual({
      status: 'unavailable',
      reason:
        'This booking is 179 minutes long; the maximum is 120 minutes. Choose an end time no later than 23:00.',
    });
  });

  it('D05: 120 minutes ending exactly at 24:00 -> available', () => {
    expect(ask(freeRoom(), '22:00', '24:00')).toEqual({ status: 'available' });
  });

  it('D06: 1 minute -> available', () => {
    expect(ask(freeRoom(), '10:00', '10:01')).toEqual({ status: 'available' });
  });

  it('D07: the end time suggested by the 121-minute message is itself accepted', () => {
    const rejected = ask(freeRoom(), '09:15', '11:16', CATALOG_NOW);
    expect(rejected.status).toBe('unavailable');
    const reason = rejected.status === 'unavailable' ? rejected.reason : '';
    const match = reason.match(/no later than (\d\d:\d\d)/);
    expect(match).not.toBeNull();
    const suggestedEnd = match![1];
    expect(ask(freeRoom(), '09:15', suggestedEnd, CATALOG_NOW)).toEqual({
      status: 'available',
    });
  });

  it('D08: evaluating a request never mutates the room', () => {
    const room: Room = {
      ...freeRoom(),
      bookings: [{ start: 840, end: 900, title: 'Faculty Meeting' }],
    };
    const before = JSON.stringify(room);
    ask(room, '10:00', '12:01');
    ask(room, '10:00', '12:00');
    expect(JSON.stringify(room)).toBe(before);
  });
});

// Retest the other rules on the real catalog after the message change (review on #4).
describe('other rules still decide on catalog rooms', () => {
  it('D09: overlap with Study Group on E-004 (11:59-12:30) -> unavailable', () => {
    const decision = ask(catalogRoom('e-004'), '11:59', '12:30', CATALOG_NOW);
    expect(decision.status).toBe('unavailable');
    expect(decision.status === 'unavailable' && decision.reason).toContain('Study Group');
  });

  it('D10: intervals touching Study Group on E-004 -> available', () => {
    expect(ask(catalogRoom('e-004'), '11:00', '12:00', CATALOG_NOW)).toEqual({
      status: 'available',
    });
    expect(ask(catalogRoom('e-004'), '13:00', '14:00', CATALOG_NOW)).toEqual({
      status: 'available',
    });
  });

  it('D11: blocked room A-102 (10:30-11:30) -> unavailable', () => {
    const decision = ask(catalogRoom('a-102'), '10:30', '11:30', CATALOG_NOW);
    expect(decision.status).toBe('unavailable');
    expect(decision.status === 'unavailable' && decision.reason).toContain('blocked');
  });
});
