import { useState } from 'react';
import { missingIds, regionOf, VARIANT_LABELS, VARIANTS, type Checklist, type Pokemon, type Variant } from '../lib/model';
import { Modal } from './Modal';

interface Props {
  pokemon: Pokemon[];
  checklist: Checklist;
  regions: string[];
  initial: { region: string; variant: Variant };
  onConfirm: (ids: number[], variant: Variant, region: string) => void;
  onClose: () => void;
}

export function TickGenerationDialog({ pokemon, checklist, regions, initial, onConfirm, onClose }: Props) {
  const [region, setRegion] = useState(initial.region);
  const [variant, setVariant] = useState(initial.variant);
  const list = pokemon.filter((p) => regionOf(p) === region);
  const ids = missingIds(list, checklist, variant);

  return (
    <Modal title="Tick a whole generation" onClose={onClose}>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm">
          Generation
          <select value={region} onChange={(e) => setRegion(e.target.value)} className="field mt-1 w-full">
            {regions.map((r) => <option key={r}>{r}</option>)}
          </select>
        </label>
        <label className="text-sm">
          Variant
          <select value={variant} onChange={(e) => setVariant(e.target.value as Variant)} className="field mt-1 w-full">
            {VARIANTS.map((v) => <option key={v} value={v}>{VARIANT_LABELS[v]}</option>)}
          </select>
        </label>
      </div>
      <p className="my-4 text-sm text-slate-600 dark:text-slate-300">
        {ids.length === 0
          ? `All ${list.length} are already ticked.`
          : `${ids.length} of ${list.length} Pokémon will be ticked as ${VARIANT_LABELS[variant]}, whatever filters are active.`}
      </p>
      <div className="flex justify-end gap-2">
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" disabled={ids.length === 0} onClick={() => onConfirm(ids, variant, region)}>
          Tick {ids.length} Pokémon
        </button>
      </div>
    </Modal>
  );
}
