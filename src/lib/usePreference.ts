import { useState } from 'react';

/** A yes/no display setting remembered on this device. */
export function usePreference(name: string, fallback: boolean): [boolean, (value: boolean) => void] {
  const key = `pokemon-dex:${name}`;
  const [value, setValue] = useState(() => {
    const stored = localStorage.getItem(key);
    return stored === null ? fallback : stored === 'true';
  });
  return [
    value,
    (next) => {
      localStorage.setItem(key, String(next));
      setValue(next);
    },
  ];
}
