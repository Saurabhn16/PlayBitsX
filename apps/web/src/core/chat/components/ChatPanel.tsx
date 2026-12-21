import { useEffect, useRef, useState, type FormEvent } from 'react';
import { PlatformEvents, type ChatMessageDto } from '@bitlobby/contracts';
import { errorMessage } from '../../../infrastructure/api/http-client';
import { emitCommand } from '../../../infrastructure/socket/socket-client';
import { useSocketEvent } from '../../../infrastructure/socket/use-socket-event';
import { toast } from '../../../shared/components/toast';
import { Button, Card } from '../../../shared/components/ui';
import { api } from '../../api';

/** Room chat. The caller must be subscribed to the room channel (lobby or game page). */
export function ChatPanel({ roomId, className }: { roomId: string; className?: string }) {
  const [messages, setMessages] = useState<ChatMessageDto[]>([]);
  const [input, setInput] = useState('');
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void api.rooms.messages(roomId).then(setMessages, () => undefined);
  }, [roomId]);

  useSocketEvent<ChatMessageDto>(PlatformEvents.chat.message, (m) => {
    if (m.roomId === roomId) setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m].slice(-100)));
  });

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'nearest' });
  }, [messages]);

  async function send(e: FormEvent) {
    e.preventDefault();
    const body = input.trim();
    if (!body) return;
    setInput('');
    try {
      await emitCommand(PlatformEvents.chat.send, { roomId, body });
    } catch (err) {
      setInput(body);
      toast.error(errorMessage(err));
    }
  }

  return (
    <Card title="Chat" className={className}>
      <div className="mb-3 h-56 space-y-2 overflow-y-auto pr-1">
        {messages.length === 0 && <p className="text-sm text-muted">Say hi 👋</p>}
        {messages.map((m) => (
          <p key={m.id} className="text-sm">
            <span className="font-semibold" style={{ color: m.user.avatarColor }}>
              {m.user.displayName}
            </span>{' '}
            <span className="text-ink/90">{m.body}</span>
          </p>
        ))}
        <div ref={bottom} />
      </div>
      <form onSubmit={send} className="flex gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          maxLength={500}
          placeholder="Message"
          className="flex-1 rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm outline-none focus:border-indigo-400"
        />
        <Button type="submit" size="sm" disabled={!input.trim()}>
          Send
        </Button>
      </form>
    </Card>
  );
}
