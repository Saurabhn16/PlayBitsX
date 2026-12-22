import type { CallDto, UpdateCallInput } from '@bitlobby/contracts';
import { errorMessage } from '../../../infrastructure/api/http-client';
import { toast } from '../../../shared/components/toast';
import { Avatar, Badge, Button } from '../../../shared/components/ui';
import { api } from '../../api';
import type { CallParticipant } from '../call-participants';
import { useCallStore } from '../call.store';
import { ringIntoCall } from '../use-start-call';
import { ParticipantAudioList } from './ParticipantAudioList';

const STATUS_TEXT: Partial<Record<CallDto['invitees'][number]['status'], string>> = { RINGING: 'Ringing…', MISSED: "Didn't answer", DECLINED: 'Declined' };

/** People and their volume, open invitations, and the host's controls. */
export function CallPeoplePanel({ call, people, canInvite }: { call: CallDto; people: CallParticipant[]; canInvite: boolean }) {
  const myId = useCallStore((s) => s.myId);
  const applyCall = useCallStore((s) => s.applyCall);
  const isHost = call.hostId === myId;

  const run = async (action: () => Promise<CallDto | void>) => {
    try {
      const updated = await action();
      if (updated) applyCall(updated);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  const update = (input: UpdateCallInput) => run(() => api.calls.update(call.id, input));

  return (
    <div className="space-y-4 text-sm">
      <ParticipantAudioList
        participants={people}
        badge={(p) => p.identity === call.hostId && <Badge tone="brand">Host</Badge>}
        action={
          isHost
            ? (p) => (
                <button
                  type="button"
                  aria-label={`Remove ${p.name} from the call`}
                  title="Remove from call"
                  className="flex h-8 w-8 items-center justify-center rounded-md text-muted hover:bg-rose-500/20 hover:text-rose-300"
                  onClick={() => window.confirm(`Remove ${p.name} from the call?`) && void run(() => api.calls.remove(call.id, p.identity))}
                >
                  ✕
                </button>
              )
            : undefined
        }
      />

      {call.invitees.length > 0 && (
        <section aria-label="Invited">
          <h3 className="mb-1 text-xs font-semibold text-muted">Invited</h3>
          <ul className="space-y-1">
            {call.invitees.map((i) => (
              <li key={i.invitationId} className="flex items-center gap-2" data-testid="call-invitee">
                <Avatar user={i.user} size={24} />
                <span className="min-w-0 flex-1 truncate">
                  {i.user.displayName} <span className="text-xs text-muted">{STATUS_TEXT[i.status]}</span>
                </span>
                {i.status === 'RINGING'
                  ? (isHost || i.inviterId === myId) && (
                      <Button size="sm" variant="ghost" onClick={() => void run(() => api.calls.cancelInvitation(i.invitationId))}>
                        Cancel
                      </Button>
                    )
                  : canInvite && (
                      <Button size="sm" variant="ghost" onClick={() => void ringIntoCall(i.user.id, i.user.displayName)}>
                        Ring again
                      </Button>
                    )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {isHost ? (
        <section aria-label="Host controls" className="space-y-1 border-t border-line pt-3">
          <h3 className="text-xs font-semibold text-muted">Host controls</h3>
          <Toggle label="Lock call" hint="Nobody new can join" checked={call.locked} onChange={(locked) => void update({ locked })} />
          <Toggle
            label="Only I can invite"
            checked={call.invitePolicy === 'HOST'}
            onChange={(only) => void update({ invitePolicy: only ? 'HOST' : 'EVERYONE' })}
          />
          <Button
            variant="danger"
            className="mt-2 min-h-10 w-full"
            onClick={() => window.confirm('End the call for everyone?') && void run(() => api.calls.end(call.id))}
          >
            End for everyone
          </Button>
        </section>
      ) : (
        (call.locked || call.invitePolicy === 'HOST') && (
          <p className="border-t border-line pt-3 text-xs text-muted">{call.locked ? 'The host locked this call.' : 'Only the host can invite people.'}</p>
        )
      )}
    </div>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange(value: boolean): void }) {
  return (
    <label className="flex min-h-10 cursor-pointer items-center justify-between gap-3">
      <span>
        {label}
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
      <input type="checkbox" role="switch" className="h-5 w-5 accent-indigo-500" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}
