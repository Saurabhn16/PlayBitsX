interface PlayerPanelProps {
  username: string;
  completedLines: number;
  isCurrentPlayer: boolean;
  isWinner: boolean;
  isMe: boolean;
}

export function PlayerPanel({
  username,
  completedLines,
  isCurrentPlayer,
  isWinner,
  isMe,
}: PlayerPanelProps) {
  return (
    <div className={`p-4 rounded-lg border flex flex-col items-center gap-2 min-w-[140px] ${
      isWinner
        ? 'bg-green-50 border-green-300'
        : isCurrentPlayer
        ? 'bg-blue-50 border-blue-300'
        : 'bg-white border-gray-300'
    }`}>
      <div className="font-semibold text-gray-800">{username}</div>
      <div className={`text-sm ${isMe ? 'text-blue-600' : 'text-gray-600'}`}>
        {isMe ? 'You' : 'Opponent'}
      </div>
      <div className="text-lg font-mono font-bold">
        {completedLines} lines
      </div>
      {isWinner && (
        <div className="text-xs bg-green-100 text-green-700 px-2 py-1 rounded">
          Winner!
        </div>
      )}
      {isCurrentPlayer && !isWinner && (
        <div className="text-xs bg-blue-100 text-blue-700 px-2 py-1 rounded">
          Your Turn
        </div>
      )}
    </div>
  );
}
