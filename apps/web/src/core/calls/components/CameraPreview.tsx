import { useEffect, useRef, useState } from 'react';

/** Shows your own camera on this device only; nothing is sent. The camera is released on unmount. */
export function CameraPreview({ className }: { className?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let gone = false;
    navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 360 } }).then(
      (s) => {
        stream = s;
        if (gone) s.getTracks().forEach((t) => t.stop());
        else if (video.current) video.current.srcObject = s;
      },
      () => !gone && setError(true),
    );
    return () => {
      gone = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  if (error) return <p className="rounded-lg bg-white/5 p-3 text-xs text-amber-300">Your camera isn't available. You can still join with voice.</p>;
  return <video ref={video} autoPlay playsInline muted data-testid="camera-preview" className={`aspect-video w-full -scale-x-100 rounded-lg bg-black object-cover ${className ?? ''}`} />;
}
