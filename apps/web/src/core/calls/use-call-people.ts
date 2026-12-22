import { useMemo } from 'react';
import { mergePeople, orderParticipants, type CallParticipant } from './call-participants';
import { useCallStore } from './call.store';

/** Everyone in our call, you first, including people who are still (re)connecting. */
export function useCallPeople(): CallParticipant[] {
  const participants = useCallStore((s) => s.participants);
  const call = useCallStore((s) => s.call);
  const myId = useCallStore((s) => s.myId);
  return useMemo(() => orderParticipants(mergePeople(participants, call, myId)), [participants, call, myId]);
}
