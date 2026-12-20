import { useState } from 'react';

interface CellProps {
  value: number;
  marked: boolean;
  isMyBoard: boolean;
  isMyTurn: boolean;
  onMark: (value: number) => void;
  isCompletedLine?: boolean;
}

export function Cell({
  value,
  marked,
  isMyBoard,
  isMyTurn,
  onMark,
  isCompletedLine = false,
}: CellProps) {
  const [isHovered, setIsHovered] = useState(false);

  const canMark = isMyBoard && isMyTurn && !marked;

  const handleClick = () => {
    if (canMark) {
      onMark(value);
    }
  };

  return (
    <div
      className={`w-12 h-12 rounded border flex items-center justify-center font-bold text-lg transition-all duration-200 ${
        marked
          ? 'bg-blue-100 text-blue-700 border-blue-500'
          : canMark && isHovered
          ? 'bg-blue-50 border-blue-300 cursor-pointer'
          : 'bg-white text-gray-700 border-gray-300'
      } ${isCompletedLine ? 'ring-2 ring-green-500' : ''}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onClick={handleClick}
      title={marked ? `Marked: ${value}` : `Click to mark ${value}`}
    >
      {value}
    </div>
  );
}
