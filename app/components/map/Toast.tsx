'use client';

// A transient message that floats over the map, mirroring the prototype's toast(). The parent remounts it
// (key={toast.id}) for each new message; this component only schedules the hide timer (async setState).

import React, { useEffect, useState } from 'react';

export default function Toast({ text }: { text: string }) {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const id = setTimeout(() => setHidden(true), 2600);
    return () => clearTimeout(id);
  }, []);

  if (!text || hidden) return null;
  return <div className="toast" role="status" aria-live="polite">{text}</div>;
}
