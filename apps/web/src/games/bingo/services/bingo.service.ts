import { useSocket } from '../../services/socket/socket.context';
import { useBingoStore } from '../store/bingo.store';
import { useEffect } from 'react';

export function useBingoSocket(roomId: string, userId: string, username: string) {
  const { socket, isConnected } = useSocket();
  const {
    setSession,
    setState,
    setMyBoard,
    setWinner,
    setError,
    setConnection,
  } = useBingoStore();

  useEffect(() => {
    if (!socket) return;

    setConnection(isConnected);

    socket.on('connect', () => setConnection(true));
    socket.on('disconnect', () => setConnection(false));
    socket.on('connect_error', (err: any) => {
      setError(err.message || 'Connection error');
    });

    socket.on('game:state', (data: any) => {
      setState(data.publicState);
      if (data.privateState && data.privateState.board) {
        const board = data.privateState.board.cells.map((row: any[]) =>
          row.map((cell: any) => cell.value)
        );
        const marked = data.privateState.board.cells.map((row: any[]) =>
          row.map((cell: any) => cell.marked)
        );
        setMyBoard(board, marked);
      }
    });

    socket.on('game:result', (data: any) => {
      setWinner(data.result.winnerId);
    });

    socket.on('room:state', (data: any) => {
      setState(data);
    });

    return () => {
      socket.off('game:state');
      socket.off('game:result');
      socket.off('room:state');
      socket.off('connect');
      socket.off('disconnect');
      socket.off('connect_error');
    };
  }, [socket, isConnected]);

  const markCell = (value: number) => {
    if (!socket) return;
    const store = useBingoStore.getState();
    socket.emit(
      'game:action',
      {
        sessionId: store.sessionId || '',
        idempotencyKey: crypto.randomUUID(),
        actionType: 'mark_cell',
        payload: { value },
        expectedStateVersion: store.stateVersion,
      },
      (ack: any) => {
        if (ack?.success) {
          // Private state updated via game:state broadcast
        } else {
          setError(ack?.error || 'Move rejected');
        }
      }
    );
  };

  const startGame = (winningThreshold: number = 5) => {
    if (!socket) return;
    socket.emit(
      'game:start',
      { roomId, winningThreshold },
      (ack: any) => {
        if (!ack?.success) {
          setError(ack?.error || 'Failed to start game');
        }
      }
    );
  };

  return { markCell, startGame, isConnected };
}
