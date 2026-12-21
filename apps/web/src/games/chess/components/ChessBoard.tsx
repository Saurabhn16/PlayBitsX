import { useMemo, useRef, useState, type PointerEvent } from 'react';
import type { ChessColour, ChessMovePayload } from '@bitlobby/contracts/games/chess';
import { Chess, type Square } from 'chess.js';
import type { PieceType } from '../utilities/chess';
import { ChessPieceShape } from './ChessPiece';

const FILES = 'abcdefgh';
const LIGHT = '#c9d3ea';
const DARK = '#5a6a96';

export interface ChessBoardProps {
  fen: string;
  orientation: ChessColour;
  lastMove?: { from: string; to: string } | null;
  /** The viewer may move pieces of this colour now. */
  moveAs?: ChessColour | null;
  onMove?(move: ChessMovePayload): void;
  size?: 'md' | 'sm';
}

/**
 * Chess board: tap a piece then a target, or drag it. Legal targets show
 * dots (captures show rings); the last move and a king in check are lit.
 */
export function ChessBoard({ fen, orientation, lastMove = null, moveAs = null, onMove, size = 'md' }: ChessBoardProps) {
  const board = useMemo(() => new Chess(fen), [fen]);
  const svg = useRef<SVGSVGElement>(null);
  const [selected, setSelected] = useState<Square | null>(null);
  const [drag, setDrag] = useState<{ from: Square; x: number; y: number } | null>(null);
  const [promotion, setPromotion] = useState<{ from: Square; to: Square } | null>(null);
  const interactive = moveAs !== null && board.turn() === moveAs;

  const toXY = (sq: string) => {
    const file = FILES.indexOf(sq[0]!);
    const rank = Number(sq[1]) - 1;
    return orientation === 'w' ? { x: file, y: 7 - rank } : { x: 7 - file, y: rank };
  };
  const toSquare = (x: number, y: number): Square | null => {
    if (x < 0 || x > 7 || y < 0 || y > 7) return null;
    return (orientation === 'w' ? `${FILES[x]}${8 - y}` : `${FILES[7 - x]}${y + 1}`) as Square;
  };
  const pointerUnits = (e: PointerEvent) => {
    const rect = svg.current!.getBoundingClientRect();
    return { x: ((e.clientX - rect.left) / rect.width) * 8, y: ((e.clientY - rect.top) / rect.height) * 8 };
  };

  const moves = useMemo(() => (selected && interactive ? board.moves({ square: selected, verbose: true }) : []), [board, selected, interactive]);
  const targets = new Map(moves.map((m) => [m.to, Boolean(m.captured)]));
  const kingInCheck = board.inCheck()
    ? board
        .board()
        .flat()
        .find((p) => p && p.type === 'k' && p.color === board.turn())?.square
    : null;

  function tryMove(from: Square, to: Square) {
    const options = board.moves({ square: from, verbose: true }).filter((m) => m.to === to);
    setSelected(null);
    if (options.length === 0) return;
    if (options.some((m) => m.promotion)) setPromotion({ from, to });
    else onMove?.({ from, to });
  }

  function down(e: PointerEvent<SVGSVGElement>) {
    if (!interactive || promotion) return;
    const { x, y } = pointerUnits(e);
    const sq = toSquare(Math.floor(x), Math.floor(y));
    if (!sq) return;
    const piece = board.get(sq);
    if (piece && piece.color === moveAs) {
      setSelected(sq);
      setDrag({ from: sq, x, y });
      svg.current!.setPointerCapture(e.pointerId);
    } else if (selected && targets.has(sq)) tryMove(selected, sq);
    else setSelected(null);
  }
  function move(e: PointerEvent<SVGSVGElement>) {
    if (drag) setDrag({ ...drag, ...pointerUnits(e) });
  }
  function up(e: PointerEvent<SVGSVGElement>) {
    if (!drag) return;
    const { x, y } = pointerUnits(e);
    const sq = toSquare(Math.floor(x), Math.floor(y));
    setDrag(null);
    if (sq && sq !== drag.from) tryMove(drag.from, sq);
  }

  return (
    <div className={size === 'sm' ? 'relative w-full max-w-60' : 'relative w-full max-w-[min(36rem,100%)]'}>
      <svg
        ref={svg}
        viewBox="0 0 800 800"
        className="h-auto w-full touch-none select-none"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => setDrag(null)}
        role="img"
        aria-label={`Chess board, ${board.turn() === 'w' ? 'white' : 'black'} to move`}
        data-testid={size === 'md' ? 'chess-board' : undefined}
        data-fen={fen}
      >
        {Array.from({ length: 64 }, (_, i) => {
          const x = i % 8;
          const y = Math.floor(i / 8);
          const sq = toSquare(x, y)!;
          const lit = lastMove && (lastMove.from === sq || lastMove.to === sq);
          return (
            <g key={sq} data-square={sq}>
              <rect x={x * 100} y={y * 100} width={100} height={100} fill={(x + y) % 2 === 0 ? LIGHT : DARK} />
              {lit && <rect x={x * 100} y={y * 100} width={100} height={100} fill="rgba(250, 204, 21, 0.38)" />}
              {selected === sq && <rect x={x * 100} y={y * 100} width={100} height={100} fill="rgba(99, 102, 241, 0.5)" />}
              {kingInCheck === sq && <circle cx={x * 100 + 50} cy={y * 100 + 50} r={48} fill="rgba(239, 68, 68, 0.55)" />}
              {x === 0 && (
                <text x={6} y={y * 100 + 20} fontSize={18} fontWeight={700} fill={(x + y) % 2 === 0 ? DARK : LIGHT}>
                  {sq[1]}
                </text>
              )}
              {y === 7 && (
                <text x={x * 100 + 86} y={794} fontSize={18} fontWeight={700} fill={(x + y) % 2 === 0 ? DARK : LIGHT}>
                  {sq[0]}
                </text>
              )}
            </g>
          );
        })}

        {board
          .board()
          .flat()
          .map((p) => {
            if (!p) return null;
            const { x, y } = toXY(p.square);
            const dragging = drag?.from === p.square;
            return (
              <g key={p.square} transform={`translate(${x * 100} ${y * 100})`} opacity={dragging ? 0.3 : 1} data-piece={`${p.color}${p.type}`} data-at={p.square}>
                <ChessPieceShape type={p.type as PieceType} colour={p.color} />
              </g>
            );
          })}

        {[...targets].map(([sq, capture]) => {
          const { x, y } = toXY(sq);
          return capture ? (
            <circle key={sq} cx={x * 100 + 50} cy={y * 100 + 50} r={44} fill="none" stroke="rgba(11, 16, 32, 0.45)" strokeWidth={8} data-target={sq} />
          ) : (
            <circle key={sq} cx={x * 100 + 50} cy={y * 100 + 50} r={14} fill="rgba(11, 16, 32, 0.4)" data-target={sq} />
          );
        })}

        {drag &&
          (() => {
            const piece = board.get(drag.from);
            return piece ? (
              <g transform={`translate(${drag.x * 100 - 50} ${drag.y * 100 - 50})`} pointerEvents="none">
                <ChessPieceShape type={piece.type as PieceType} colour={piece.color} />
              </g>
            ) : null;
          })()}
      </svg>

      {promotion && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/40" role="dialog" aria-label="Promote to">
          <div className="flex gap-2 rounded-xl border border-line bg-surface p-3 shadow-xl">
            {(['q', 'r', 'b', 'n'] as const).map((type) => (
              <button
                key={type}
                type="button"
                className="h-14 w-14 rounded-lg bg-surface-2 hover:bg-indigo-500/30"
                onClick={() => {
                  onMove?.({ ...promotion, promotion: type });
                  setPromotion(null);
                }}
                aria-label={{ q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' }[type]}
              >
                <svg viewBox="0 0 100 100" className="h-full w-full">
                  <ChessPieceShape type={type} colour={moveAs ?? 'w'} />
                </svg>
              </button>
            ))}
            <button type="button" className="px-2 text-xs text-muted" onClick={() => setPromotion(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
