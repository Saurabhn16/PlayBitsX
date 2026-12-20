import { create } from 'zustand';

interface BingoState {
  sessionId: string | null;
  stateVersion: number;
  status: 'WAITING' | 'PLAYING' | 'COMPLETED';
  currentTurnId: string | null;
  winnerId: string | null;
  winningThreshold: number;
  myBoard: number[][] | null;
  myMarked: boolean[][] | null;
  myCompletedLines: number;
  players: Record<string, { completedLines: number; isWinner: boolean }>;
  isConnected: boolean;
  error: string | null;

  setSession: (sessionId: string) => void;
  setState: (state: any) => void;
  setMyBoard: (board: number[][], marked: boolean[][]) => void;
  markCell: (value: number) => void;
  setWinner: (winnerId: string) => void;
  setError: (error: string | null) => void;
  setConnection: (connected: boolean) => void;
  reset: () => void;
}

export const useBingoStore = create<BingoState>((set) => ({
  sessionId: null,
  stateVersion: 1,
  status: 'WAITING',
  currentTurnId: null,
  winnerId: null,
  winningThreshold: 5,
  myBoard: null,
  myMarked: null,
  myCompletedLines: 0,
  players: {},
  isConnected: false,
  error: null,

  setSession: (sessionId) => set({ sessionId }),
  setState: (state) =>
    set((prev) => ({
      status: state.status || prev.status,
      stateVersion: state.version || prev.stateVersion,
      currentTurnId: state.currentTurnId || prev.currentTurnId,
      winnerId: state.winnerId || prev.winnerId,
      winningThreshold: state.winningThreshold || prev.winningThreshold,
      players: state.players || prev.players,
    })),
  setMyBoard: (board, marked) =>
    set({
      myBoard: board,
      myMarked: marked,
      myCompletedLines: 0,
    }),
  markCell: (value) =>
    set((prev) => {
      if (!prev.myBoard || !prev.myMarked) return prev;
      const newMarked = prev.myMarked.map((row) =>
        row.map((cell, idx) => {
          const rowIdx = prev.myBoard!.findIndex((r) => r.includes(value));
          const colIdx = prev.myBoard![rowIdx]?.indexOf(value) || 0;
          return prev.myBoard![rowIdx][colIdx] === value ? true : cell;
        })
      );
      return { myMarked: newMarked };
    }),
  setWinner: (winnerId) => set({ winnerId, status: 'COMPLETED' }),
  setError: (error) => set({ error }),
  setConnection: (isConnected) => set({ isConnected }),
  reset: () =>
    set({
      sessionId: null,
      stateVersion: 1,
      status: 'WAITING',
      currentTurnId: null,
      winnerId: null,
      myBoard: null,
      myMarked: null,
      myCompletedLines: 0,
      players: {},
      error: null,
    }),
}));
