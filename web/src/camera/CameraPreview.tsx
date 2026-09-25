import { useEffect, useRef, useState } from 'react';
import { watchPreview } from './preview';
import './CameraPreview.css';

/**
 * What the camera sees while it is on, for the people around (preview.ts). Hidden from TalkBack and from taps:
 * the voice button underneath stays the only control, and everything is still spoken.
 */
export function CameraPreview() {
  const video = useRef<HTMLVideoElement>(null);
  const [on, setOn] = useState(false);

  useEffect(
    () =>
      watchPreview((stream) => {
        if (video.current) video.current.srcObject = stream;
        setOn(stream !== null);
      }),
    [],
  );

  return <video ref={video} className="camera-preview" hidden={!on} autoPlay muted playsInline aria-hidden="true" />;
}
