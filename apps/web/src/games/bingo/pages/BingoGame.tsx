import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useSocket } from '../../../services/socket/socket.context';
import { useAuth } from '../../../features/auth/auth.context';
import { useBingoStore } from '../store/bingo.store';
import { useBingoSocket } from '../services/bingo.service';
import { BingoBoard } from '../components/BingoBoard';
import { PlayerPanel } from '../components/PlayerPanel';
import { Chat } from '../components/Chat';

export default function BingoGame() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const { socket, isConnected } = useSocket();
  const { user } = useAuth();
  const {
    sessionId: storeSessionId,
    stateVersion,
    status,
    currentTurnId,
    winnerId,
    winningThreshold,
    myBoard,
    myMarked,
    myCompletedLines,
    players,
    setSession,
    setError,
  } = useBingoStore();

  const { markCell, startGame, isConnected: socketConnected } = useBingoSocket(
    sessionId || '',
    user?.id || '',
    user?.username || 'Player'
  );

  useEffect(() => {
    if (sessionId) {
      setSession(sessionId);
    }
  }, [sessionId, setSession]);

  if (!user) {
    navigate('/login');
    return null;
  }

  if (!sessionId) {
    navigate('/dashboard');
    return null;
  }

  // Mock player data for demo - in production this comes from backend state
  const playerList = [
    { id: user.id, username: user.username, completedLines: myCompletedLines, isWinner: winnerId === user.id, isMe: true },
    { id: 'opponent-1', username: 'Opponent', completedLines: 0, isWinner: winnerId === 'opponent-1', isMe: false },
  ];

  const isMyTurn = currentTurnId === user.id;
  const isGameOver = status === 'COMPLETED';

  // Initialize board if not set
  useEffect(() => {
    if (!myBoard && socket) {
      // Request initial state via reconnect
      socket.emit(
        'game:reconnect',
        { sessionId },
        (ack: any) => {
          if (!ack?.success) {
            setError(ack?.error || 'Failed to reconnect to game');
          }
        }
      );
    }
  }, [socket, sessionId, setError]);

  return (
    <div className="min-h-screen bg-gray-50 p-4 md:p-8">
      <div className="max-w-5xl mx-auto">
        <header className="mb-6 flex justify-between items-center">
          <h1 className="text-2xl font-bold text-gray-800">Bingo Arena</h1>
          <div className="flex items-center gap-3">
            <span className={`px-2 py-1 rounded text-xs font-medium ${
              isConnected ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
            }`}>
              {isConnected ? 'Connected' : 'Disconnected'}
            </span>
            <button
              onClick={() => navigate('/dashboard')}
              className="text-sm text-blue-600 hover:underline"
            >
              Leave Game
            </button>
          </div>
        </header>

        {setError && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded text-red-700 text-sm">
            {setError}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Main Game Area */}
          <div className="lg:col-span-7">
            <div className="bg-white rounded-lg shadow p-6">
              <div className="mb-6 flex justify-between items-center">
                <div>
                  <h2 className="text-xl font-bold">Game Session</h2>
                  <p className="text-sm text-gray-500">Session: {sessionId}</p>
                </div>
                <div className="text-right">
                  <div className="text-sm font-medium">
                    Status: {status === 'PLAYING' ? 'Playing' : status === 'COMPLETED' ? 'Completed' : 'Waiting'}
                  </div>
                  <div className="text-sm text-gray-500">Target: {winningThreshold} lines</div>
                </div>
              </div>

              {!isGameOver && (
                <div className="mb-6 flex justify-center">
                  <div className={`px-4 py-2 rounded-full font-semibold ${
                    isMyTurn ? 'bg-blue-100 text-blue-700 border border-blue-300' : 'bg-gray-100 text-gray-500'
                  }`}>
                    {isMyTurn ? 'Your Turn' : "Opponent's Turn"}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-8">
                <div className="flex flex-col items-center">
                  <h3 className="text-lg font-semibold mb-2">Your Board</h3>
                  {myBoard && myMarked && (
                    <BingoBoard
                      board={myBoard}
                      marked={myMarked}
                      isMyBoard={true}
                      isMyTurn={isMyTurn}
                      onMark={markCell}
                      completedLines={myCompletedLines}
                    />
                  )}
                  {!myBoard && (
                    <div className="h-64 flex items-center justify-center bg-gray-100 rounded text-gray-400">
                      Loading board...
                    </div>
                  )}
                </div>

                <div className="flex flex-col items-center">
                  <h3 className="text-lg font-semibold mb-2">Opponent Board</h3>
                  <div className="h-64 w-full flex items-center justify-center bg-gray-100 rounded">
                    <div className="text-gray-400 text-sm">Private board hidden</div>
                  </div>
                </div>
              </div>

              {isGameOver && winnerId && (
                <div className="mt-6 p-4 bg-green-50 border border-green-200 rounded text-center">
                  <h3 className="text-xl font-bold text-green-800">
                    {winnerId === user.id ? 'You Win!' : 'Game Over'}
                  </h3>
                  <p className="text-gray-600">
                    {winnerId === user.id ? 'Congratulations!' : 'Better luck next time.'}
                  </p>
                  <button
                    onClick={() => navigate(`/results/${sessionId}`)}
                    className="mt-3 bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700 text-sm"
                  >
                    View Results
                  </button>
                </div>
              )}

              {!isGameOver && !myBoard && (
                <div className="mt-6 flex justify-center">
                  <button
                    onClick={() => startGame(winningThreshold)}
                    disabled={!isMyTurn}
                    className="bg-blue-600 text-white px-6 py-2 rounded hover:bg-blue-700 disabled:opacity-50 text-sm font-medium"
                  >
                    Start Game
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Sidebar */}
          <div className="lg:col-span-5">
            <div className="bg-white rounded-lg shadow p-4 mb-6">
              <h3 className="font-bold mb-3">Players</h3>
              <div className="space-y-2">
                {playerList.map((p) => (
                  <PlayerPanel
                    key={p.id}
                    username={p.username}
                    completedLines={p.completedLines}
                    isCurrentPlayer={currentTurnId === p.id}
                    isWinner={p.isWinner}
                    isMe={p.isMe}
                  />
                ))}
              </div>
            </div>

            <div className="bg-white rounded-lg shadow p-4">
              <h3 className="font-bold mb-3">Chat</h3>
              <Chat roomId={sessionId} username={user.username} userId={user.id} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
