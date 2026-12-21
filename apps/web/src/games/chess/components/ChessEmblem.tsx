import { ChessPieceShape } from './ChessPiece';

/** Catalog artwork: a knight. */
export function ChessEmblem({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <ChessPieceShape type="n" colour="w" />
    </svg>
  );
}
