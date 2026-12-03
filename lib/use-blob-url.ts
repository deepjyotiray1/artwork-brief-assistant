"use client";

import { useEffect, useState } from "react";

/**
 * Creates a temporary object URL for a Blob/File and revokes it automatically
 * when the Blob changes or the component unmounts.
 */
export function useBlobUrl(blob: Blob | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!blob) {
      const frame = requestAnimationFrame(() => setUrl(null));
      return () => cancelAnimationFrame(frame);
    }

    let revoked = false;
    const objectUrl = URL.createObjectURL(blob);
    const frame = requestAnimationFrame(() => {
      if (!revoked) {
        setUrl(objectUrl);
      }
    });

    return () => {
      revoked = true;
      cancelAnimationFrame(frame);
      URL.revokeObjectURL(objectUrl);
    };
  }, [blob]);

  return blob ? url : null;
}
