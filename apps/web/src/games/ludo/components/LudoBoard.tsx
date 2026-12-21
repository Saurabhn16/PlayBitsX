import { useEffect, useRef, useState } from 'react';
import { LUDO_SAFE_SQUARES, ludoTarget, type LudoMove, type LudoPublicPlayer } from '@bitlobby/contracts/games/ludo';
import { seatShapePath } from '../../../shared/components/seat-shape';
import { seatStyle } from '../../../shared/constants/seats';
import { useMediaQuery } from '../../../shared/hooks/use-media-query';
import { baseRect, homeColumn, homeTriangle, hopPath, rotate, tokenPoint, trackPoint, type Point } from '../utilities/board';

export interface LudoBoardProps {
  players: readonly LudoPublicPlayer[];
  /** The viewer's colour; their corner is drawn bottom-left. */
  viewerColour?: number;
  currentPlayerId?: string | null;
  /** Tokens the viewer may move now, with the roll. */
  movable?: { playerId: string; tokens: readonly number[]; roll: number; bounce: boolean } | null;
  lastMove?: LudoMove | null;
  onMove?(token: number): void;
  size?: 'md' | 'sm';
}

type Positions = Record<string, number[]>;
const positionsOf = (players: readonly LudoPublicPlayer[]): Positions => Object.fromEntries(players.map((p) => [p.id, [...p.tokens]]));
const STAR = (cx: number, cy: number, r: number) =>
  Array.from({ length: 10 }, (_, i) => {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const d = i % 2 === 0 ? r : r * 0.45;
    return `${cx + d * Math.cos(a)},${cy + d * Math.sin(a)}`;
  }).join(' ');

/**
 * The Ludo board as SVG in board units (15 × 15). Tokens hop one square every
 * 60 ms after a move; movable tokens pulse and show where they would land.
 */
export function LudoBoard({ players, viewerColour = 0, currentPlayerId = null, movable = null, lastMove = null, onMove, size = 'md' }: LudoBoardProps) {
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const [shown, setShown] = useState<Positions>(() => positionsOf(players));
  const lastSequence = useRef(lastMove?.sequence ?? 0);
  const turn = (4 - viewerColour) % 4;
  const view = (p: Point) => rotate(p, turn);

  useEffect(() => {
    const target = positionsOf(players);
    const move = lastMove;
    if (!move || move.sequence === lastSequence.current || move.token === null || move.from === null || reduced) {
      lastSequence.current = move?.sequence ?? lastSequence.current;
      setShown(target);
      return;
    }
    lastSequence.current = move.sequence;
    const token = move.token;
    const path = hopPath(move.from, move.roll);
    // Replay from just before the move: the mover at its start, captured tokens still out.
    let frame: Positions = { ...target, [move.playerId]: target[move.playerId]!.map((t, i) => (i === token ? move.from! : t)) };
    for (const c of move.captured) frame = { ...frame, [c.playerId]: frame[c.playerId]!.map((t, i) => (i === c.token ? c.from : t)) };
    setShown(frame);
    let step = 0;
    const timer = setInterval(() => {
      if (step < path.length) {
        const at = path[step++]!;
        frame = { ...frame, [move.playerId]: frame[move.playerId]!.map((t, i) => (i === token ? at : t)) };
        setShown(frame);
      } else {
        clearInterval(timer);
        setShown(target); // captured tokens fly home
      }
    }, 60);
    return () => clearInterval(timer);
  }, [players, lastMove, reduced]);

  const racing = players.filter((p) => p.status !== 'FORFEITED');
  // Tokens sharing a square are fanned out and counted.
  const spots = new Map<string, Array<{ player: LudoPublicPlayer; token: number }>>();
  const tokens = racing.flatMap((player) =>
    (shown[player.id] ?? player.tokens).map((progress, token) => {
      const [y, x] = view(tokenPoint(player.colour, progress, token));
      const key = `${y.toFixed(2)},${x.toFixed(2)}`;
      spots.set(key, [...(spots.get(key) ?? []), { player, token }]);
      return { player, token, progress, y, x, key };
    }),
  );
  const fan = (key: string, player: LudoPublicPlayer, token: number) => {
    const here = spots.get(key)!;
    if (here.length < 2) return [0, 0];
    const i = here.findIndex((h) => h.player.id === player.id && h.token === token);
    const offsets = [[-0.2, -0.2], [0.2, 0.2], [0.2, -0.2], [-0.2, 0.2]];
    return offsets[i % 4]!;
  };

  return (
    <svg
      viewBox="0 0 15 15"
      className={size === 'sm' ? 'h-auto w-full max-w-60' : 'h-auto w-full max-w-[min(36rem,100%)] select-none touch-manipulation'}
      role="img"
      aria-label="Ludo board"
      data-testid={size === 'md' ? 'ludo-board' : undefined}
    >
      <rect width={15} height={15} rx={0.4} fill="#18213f" />
      {[0, 1, 2, 3].map((colour) => {
        const { x, y } = baseRect(colour);
        const [vy, vx] = view([y + 3, x + 3]);
        const style = seatStyle(colour);
        const owner = players.find((p) => p.colour === colour);
        const active = owner && owner.id === currentPlayerId;
        return (
          <g key={colour}>
            <rect x={vx - 3} y={vy - 3} width={6} height={6} rx={0.4} fill={style.color} opacity={owner ? 0.9 : 0.25} stroke={active ? '#fff' : 'none'} strokeWidth={0.12} />
            <rect x={vx - 2.2} y={vy - 2.2} width={4.4} height={4.4} rx={0.4} fill="#f8fafc" opacity={0.95} />
            {[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([dy, dx]) => (
              <circle key={`${dy}${dx}`} cx={vx + dx!} cy={vy + dy!} r={0.55} fill={style.color} opacity={0.25} />
            ))}
          </g>
        );
      })}

      {Array.from({ length: 52 }, (_, square) => {
        const [y, x] = view(trackPoint(square));
        const start = square % 13 === 0 ? seatStyle(square / 13).color : null;
        return (
          <g key={square}>
            <rect x={x - 0.5} y={y - 0.5} width={1} height={1} fill={start ?? '#f1f5f9'} stroke="#94a3b8" strokeWidth={0.04} />
            {LUDO_SAFE_SQUARES.includes(square) && <polygon points={STAR(x, y, 0.36)} fill={start ? '#fff' : '#64748b'} opacity={0.9} />}
          </g>
        );
      })}
      {[0, 1, 2, 3].flatMap((colour) =>
        homeColumn(colour).map((p, i) => {
          const [y, x] = view(p);
          return <rect key={`${colour}-${i}`} x={x - 0.5} y={y - 0.5} width={1} height={1} fill={seatStyle(colour).color} opacity={0.75} stroke="#94a3b8" strokeWidth={0.04} />;
        }),
      )}
      {[0, 1, 2, 3].map((colour) => (
        <polygon key={colour} points={homeTriangle((colour + turn) % 4)} fill={seatStyle(colour).color} />
      ))}

      {/* Where each movable token would land. */}
      {movable &&
        movable.tokens.map((token) => {
          const player = players.find((p) => p.id === movable.playerId)!;
          const to = ludoTarget(player.tokens[token]!, movable.roll, movable.bounce);
          if (to === null) return null;
          const [y, x] = view(tokenPoint(player.colour, to, token));
          return <circle key={`ghost-${token}`} cx={x} cy={y} r={0.36} fill="none" stroke={seatStyle(player.colour).color} strokeWidth={0.08} strokeDasharray="0.15 0.1" />;
        })}

      {tokens.map(({ player, token, y, x, key }) => {
        const style = seatStyle(player.colour);
        const canMove = movable?.playerId === player.id && movable.tokens.includes(token);
        const [dy, dx] = fan(key, player, token);
        const count = spots.get(key)!.filter((s) => s.player.id === player.id).length;
        return (
          <g
            key={`${player.id}-${token}`}
            style={{ transform: `translate(${x + dx!}px, ${y + dy!}px)`, transition: reduced ? undefined : 'transform 150ms ease-out' }}
            className={canMove ? 'cursor-pointer' : undefined}
            onClick={canMove ? () => onMove?.(token) : undefined}
            data-token={`${player.id}:${token}`}
            data-movable={canMove || undefined}
            role={canMove ? 'button' : undefined}
            aria-label={canMove ? `Move token ${token + 1}` : undefined}
          >
            {canMove && <circle r={0.75} fill="transparent" />}
            <circle r={0.38} fill={style.color} stroke="#fff" strokeWidth={0.08} className={canMove ? 'animate-beckon' : undefined} />
            <path d={seatShapePath(style.shape, 0, 0, 0.18)} fill="#fff" fillRule="evenodd" opacity={0.9} pointerEvents="none" />
            {count > 1 && token === spots.get(key)!.find((s) => s.player.id === player.id)!.token && (
              <g pointerEvents="none">
                <rect x={0.15} y={-0.65} width={0.6} height={0.38} rx={0.18} fill="#0b1020" />
                <text x={0.45} y={-0.38} fontSize={0.3} textAnchor="middle" fill="#fff" fontWeight={700}>
                  ×{count}
                </text>
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
}
