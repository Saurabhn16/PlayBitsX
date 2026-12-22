import { describe, expect, it } from 'vitest';
import { DEFAULT_AUDIO_PREF, clampVolume, effectiveVolume, volumePercent, withMuteToggled, withVolume } from '../call-audio';
import {
  PANEL_LIMITS,
  clampPoint,
  defaultPanelLayout,
  fitWidth,
  handleCorner,
  panelHeight,
  placementFor,
  positionFor,
  resizedWidth,
  type Bounds,
} from '../call-panel.geometry';
import type { CallDto } from '@bitlobby/contracts';
import { mergePeople, orderParticipants, pageOf, parseParticipantMetadata, pickMainParticipant, type CallParticipant } from '../call-participants';

const desktop: Bounds = { left: 10, top: 74, right: 1430, bottom: 890 };
const phone: Bounds = { left: 10, top: 66, right: 380, bottom: 760 };

describe('panel geometry', () => {
  it('docks to the top-right corner by default on desktop and bottom-right compact on phones', () => {
    const d = defaultPanelLayout(1440);
    expect(d).toMatchObject({ mode: 'expanded', placement: { corner: 'top-right' } });
    const size = { width: 300, height: panelHeight('expanded', 300, true) };
    expect(positionFor(d.placement, size, desktop)).toEqual({ x: 1430 - 300, y: 74 });

    expect(defaultPanelLayout(820)).toMatchObject({ mode: 'compact', placement: { corner: 'top-right' } });
    const p = defaultPanelLayout(390);
    expect(p).toMatchObject({ mode: 'compact', placement: { corner: 'bottom-right' } });
    const compact = { width: 152, height: panelHeight('compact', 152, false) };
    expect(positionFor(p.placement, compact, phone)).toEqual({ x: 380 - 152, y: 760 - compact.height });
  });

  it('keeps the 16:9 video aspect ratio when computing height', () => {
    expect(panelHeight('compact', 320, false)).toBe(180 + 40);
    expect(panelHeight('expanded', 320, true)).toBe(36 + 180 + 64 + 52);
    expect(panelHeight('expanded', 320, false)).toBe(36 + 180 + 52);
  });

  it('enforces min and max width, and never exceeds the viewport', () => {
    expect(fitWidth('expanded', 100, desktop, true)).toBe(PANEL_LIMITS.expanded.min);
    expect(fitWidth('expanded', 5000, desktop, true)).toBe(PANEL_LIMITS.expanded.max);
    expect(fitWidth('compact', 50, desktop, false)).toBe(PANEL_LIMITS.compact.min);
    // A short landscape phone: the panel shrinks so its full height fits.
    const short: Bounds = { left: 10, top: 60, right: 830, bottom: 370 };
    const w = fitWidth('expanded', 560, short, true);
    expect(panelHeight('expanded', w, true)).toBeLessThanOrEqual(370 - 60);
    // A very narrow screen: never wider than the available width.
    expect(fitWidth('expanded', 400, { left: 10, top: 60, right: 230, bottom: 700 }, true)).toBe(220);
  });

  it('clamps a dragged panel inside the viewport', () => {
    const size = { width: 300, height: 200 };
    expect(clampPoint({ x: -50, y: -50 }, size, desktop)).toEqual({ x: 10, y: 74 });
    expect(clampPoint({ x: 5000, y: 5000 }, size, desktop)).toEqual({ x: 1130, y: 690 });
    expect(clampPoint({ x: 400, y: 300 }, size, desktop)).toEqual({ x: 400, y: 300 });
  });

  it('snaps a dropped panel to the nearest of all four corners', () => {
    const size = { width: 300, height: 200 };
    expect(placementFor({ x: 20, y: 80 }, size, desktop)).toEqual({ corner: 'top-left' });
    expect(placementFor({ x: 1100, y: 80 }, size, desktop)).toEqual({ corner: 'top-right' });
    expect(placementFor({ x: 15, y: 680 }, size, desktop)).toEqual({ corner: 'bottom-left' });
    expect(placementFor({ x: 900, y: 500 }, size, desktop)).toEqual({ corner: 'bottom-right' });
    // Dropped mid-screen (over the board) it still ends up flush in a corner.
    expect(positionFor(placementFor({ x: 400, y: 300 }, size, desktop), size, desktop)).toEqual({ x: 10, y: 74 });
  });

  it('stays docked to its corner when the viewport changes', () => {
    const size = { width: 260, height: 190 };
    const placement = placementFor({ x: 1160, y: 690 }, size, desktop);
    const narrower = { ...desktop, right: 1000, bottom: 700 };
    expect(positionFor(placement, size, narrower)).toEqual({ x: 740, y: 510 });
  });

  it('resizes from the corner opposite the docked one', () => {
    expect(handleCorner('top-right')).toBe('bottom-left');
    expect(handleCorner('bottom-left')).toBe('top-right');
    // Dragging a bottom-left handle further left widens the panel.
    expect(resizedWidth(300, -40, 0, 'bottom-left')).toBe(340);
    // Dragging a bottom-right handle down by 45px widens by 80px (16:9).
    expect(resizedWidth(300, 0, 45, 'bottom-right')).toBe(380);
    expect(resizedWidth(300, 20, -90, 'bottom-right')).toBe(140);
  });
});

describe('participant audio preferences', () => {
  it('clamps volume to 0–200%', () => {
    expect(clampVolume(-1)).toBe(0);
    expect(clampVolume(3)).toBe(2);
    expect(clampVolume(Number.NaN)).toBe(1);
    expect(volumePercent(1.5)).toBe('150%');
  });

  it('applies individual mute without losing the chosen volume', () => {
    let prefs = withVolume({}, 'bob', 1.6);
    expect(effectiveVolume(prefs.bob, false)).toBe(1.6);
    prefs = withMuteToggled(prefs, 'bob');
    expect(prefs.bob).toEqual({ volume: 1.6, muted: true });
    expect(effectiveVolume(prefs.bob, false)).toBe(0);
    prefs = withMuteToggled(prefs, 'bob');
    expect(effectiveVolume(prefs.bob, false)).toBe(1.6);
  });

  it('global mute silences everyone but keeps individual preferences', () => {
    const prefs = withMuteToggled(withVolume({}, 'bob', 0.4), 'carol');
    expect(effectiveVolume(prefs.bob, true)).toBe(0);
    expect(effectiveVolume(prefs.carol, true)).toBe(0);
    expect(effectiveVolume(prefs.bob, false)).toBe(0.4);
    expect(effectiveVolume(prefs.carol, false)).toBe(0);
    expect(effectiveVolume(undefined, false)).toBe(DEFAULT_AUDIO_PREF.volume);
  });

  it('raising the volume of a muted player unmutes them; preferences are per player', () => {
    const prefs = withVolume(withMuteToggled({}, 'bob'), 'bob', 1.2);
    expect(prefs.bob).toEqual({ volume: 1.2, muted: false });
    expect(prefs.carol).toBeUndefined();
  });
});

const person = (identity: string, extra: Partial<CallParticipant> = {}): CallParticipant => ({
  identity,
  name: identity,
  avatarColor: '#fff',
  isLocal: false,
  isSpeaking: false,
  micEnabled: true,
  cameraEnabled: false,
  screenSharing: false,
  joinedAt: 0,
  ...extra,
});

describe('main participant selection', () => {
  const me = person('me', { isLocal: true });
  it('prefers pin, then screen share, then last speaker, then camera, then first remote, then me', () => {
    const bob = person('bob', { joinedAt: 1 });
    const carol = person('carol', { joinedAt: 2, cameraEnabled: true });
    const dan = person('dan', { joinedAt: 3 });
    expect(pickMainParticipant([me], null, null)?.identity).toBe('me');
    expect(pickMainParticipant([me, bob], null, null)?.identity).toBe('bob');
    expect(pickMainParticipant([me, bob, carol], null, null)?.identity).toBe('carol');
    expect(pickMainParticipant([me, bob, carol, dan], null, 'dan')?.identity).toBe('dan');
    const sharing = person('dan', { screenSharing: true });
    expect(pickMainParticipant([me, bob, carol, sharing], null, 'bob')?.identity).toBe('dan');
    expect(pickMainParticipant([me, bob, carol, sharing], 'bob', 'carol')?.identity).toBe('bob');
    // A pinned or last speaker who left is ignored.
    expect(pickMainParticipant([me, bob], 'gone', 'gone')?.identity).toBe('bob');
  });

  it('orders you first, then by join time, for up to five players', () => {
    const list = [person('e', { joinedAt: 5 }), person('c', { joinedAt: 3 }), me, person('b', { joinedAt: 2 }), person('d', { joinedAt: 4 })];
    expect(orderParticipants(list).map((p) => p.identity)).toEqual(['me', 'b', 'c', 'd', 'e']);
  });

  it('adds people the server keeps a place for, without duplicating anyone', () => {
    const user = (id: string) => ({ id, username: id, displayName: id.toUpperCase(), avatarColor: '#123' });
    const call = {
      people: [
        { user: user('me'), status: 'connected' },
        { user: user('bob'), status: 'reconnecting' },
        { user: user('cat'), status: 'reconnecting' },
      ],
    } as CallDto;
    const merged = mergePeople([me, person('bob')], call, 'me');
    expect(merged.map((p) => [p.identity, p.away ?? false])).toEqual([['me', false], ['bob', false], ['cat', true]]);
    // While our own connection is down, everyone (us included) stays visible.
    expect(mergePeople([], call, 'me').map((p) => [p.name, p.isLocal])).toEqual([['ME', true], ['BOB', false], ['CAT', false]]);
    expect(mergePeople([me], null, 'me')).toEqual([me]);
  });

  it('pages tiles and falls back when a page disappears', () => {
    const items = Array.from({ length: 16 }, (_, i) => i);
    expect(pageOf(items, 1, 9)).toEqual({ items: [9, 10, 11, 12, 13, 14, 15], page: 1, pages: 2 });
    expect(pageOf(items.slice(0, 9), 1, 9)).toMatchObject({ page: 0, pages: 1 });
    expect(pageOf([], 0, 9)).toEqual({ items: [], page: 0, pages: 1 });
  });

  it('parses participant metadata defensively', () => {
    expect(parseParticipantMetadata('{"avatarColor":"#123","username":"bob"}')).toEqual({ avatarColor: '#123', username: 'bob' });
    expect(parseParticipantMetadata('not json')).toEqual({});
    expect(parseParticipantMetadata(undefined)).toEqual({});
  });
});
