import type { Pokemon } from '../lib/model';

/** `crossOrigin` lets the service worker store the image at its real size. */
export function Sprite({ pokemon, className }: { pokemon: Pokemon; className: string }) {
  return <img src={pokemon.sprite} alt="" loading="lazy" crossOrigin="anonymous" referrerPolicy="no-referrer" className={`object-contain ${className}`} />;
}
