import { useState } from 'react';
import { MAX_NOTE_LENGTH, type Pokemon } from '../lib/model';
import { Modal } from './Modal';

interface Props {
  pokemon: Pokemon;
  note: string;
  onSave: (text: string) => void;
  onClose: () => void;
}

export function NoteDialog({ pokemon, note, onSave, onClose }: Props) {
  const [text, setText] = useState(note);
  return (
    <Modal title={pokemon.name} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave(text);
        }}
      >
        <label className="text-sm">
          Note
          <textarea autoFocus rows={6} maxLength={MAX_NOTE_LENGTH} value={text} onChange={(e) => setText(e.target.value)} className="field mt-1 w-full resize-y" />
        </label>
        <p className="mb-4 text-xs text-slate-500 dark:text-slate-400">
          {text.length} / {MAX_NOTE_LENGTH}{note && ' · Save it empty to delete the note.'}
        </p>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary">Save note</button>
        </div>
      </form>
    </Modal>
  );
}
