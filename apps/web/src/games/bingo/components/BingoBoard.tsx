import { Cell } from './Cell';

interface BingoBoardProps {
  board: number[][];
  marked: boolean[][];
  isMyBoard: boolean;
  isMyTurn: boolean;
  onMark: (value: number) => void;
  completedLines?: number;
}

export function BingoBoard({
  board,
  marked,
  isMyBoard,
  isMyTurn,
  onMark,
  completedLines,
}: BingoBoardProps) {
  return (
    <div className="flex flex-col items-center gap-4">
      {completedLines !== undefined && (
        <div className="text-sm font-medium text-gray-600">
          Completed Lines: {completedLines}
        </div>
      )}
      <div className="grid grid-cols-5 gap-1 p-1 bg-gray-200 rounded-lg">
        {board.map((row, rowIndex) =>
          row.map((value, colIndex) => (
            <Cell
              key={`${rowIndex}-${colIndex}`}
              value={value}
              marked={marked[rowIndex][colIndex]}
              isMyBoard={isMyBoard}
              isMyTurn={isMyTurn}
              onMark={onMark}
            />
          ))
        )}
      </div>
    </div>
  );
}
