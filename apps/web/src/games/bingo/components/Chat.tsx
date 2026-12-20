import { useState, useEffect } from 'react';
import { useSocket } from '../../../services/socket/socket.context';

interface ChatProps {
  roomId: string;
  username: string;
  userId: string;
}

export function Chat({ roomId, username, userId }: ChatProps) {
  const { socket } = useSocket();
  const [messages, setMessages] = useState<{ username: string; message: string }[]>([]);
  const [input, setInput] = useState('');

  useEffect(() => {
    if (!socket) return;
    socket.on('chat:message', (msg: { username: string; message: string }) => {
      setMessages((prev) => [...prev, msg]);
    });
    return () => {
      socket.off('chat:message');
    };
  }, [socket]);

  const sendMessage = () => {
    if (!input.trim() || !socket) return;
    socket.emit(
      'chat:send',
      { roomId, message: input },
      (ack: any) => {
        if (ack?.success) {
          setInput('');
        }
      }
    );
  };

  return (
    <div className="h-96 border rounded-lg flex flex-col">
      <div className="p-2 border-b font-semibold bg-gray-50">Chat</div>
      <div className="flex-1 overflow-y-auto p-2 space-y-2">
        {messages.map((m, i) => (
          <div key={i} className="text-sm p-1 rounded bg-gray-100">
            <span className="font-bold">{m.username}:</span> {m.message}
          </div>
        ))}
      </div>
      <div className="p-2 border-t flex gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyPress={(e) => e.key === 'Enter' && sendMessage()}
          placeholder="Type a message..."
          className="flex-1 border rounded p-1 text-sm"
        />
        <button
          onClick={sendMessage}
          disabled={!input.trim() || !socket}
          className="bg-blue-600 text-white px-3 py-1 rounded text-sm hover:bg-blue-700 disabled:opacity-50"
        >
          Send
        </button>
      </div>
    </div>
  );
}
