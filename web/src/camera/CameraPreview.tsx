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

  return (
    <div className="camera-preview" hidden={!on} aria-hidden="true">
      <video ref={video} autoPlay muted playsInline />
      <span className="camera-rec" />
    </div>
  );
}
