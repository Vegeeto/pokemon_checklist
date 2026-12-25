import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { User } from 'firebase/auth';
import { beforeEach, expect, it, vi } from 'vitest';
import { generationFromId } from '../lib/model';
import { syncPokedex } from '../lib/sync';
import { useChecklist } from '../lib/useChecklist';
import { PartialSaveError, saveNote, setVariant } from '../lib/writes';
import { ChecklistPage } from './ChecklistPage';

vi.mock('../firebase', () => ({ auth: {}, db: {} }));
vi.mock('../lib/useChecklist');
vi.mock('../lib/writes', async (original) => ({
  ...(await original<typeof import('../lib/writes')>()),
  setVariant: vi.fn(),
  saveNote: vi.fn(),
}));
vi.mock('../lib/sync');

const mon = (id: number, name: string) => ({ id, name, generation: generationFromId(id), sprite: 'x.png' });
type Data = ReturnType<typeof useChecklist>;

function show(change: Partial<Data> = {}) {
  vi.mocked(useChecklist).mockReturnValue({
    pokemon: [mon(1, 'bulbasaur'), mon(4, 'charmander'), mon(25, 'pikachu'), mon(152, 'chikorita')],
    checklist: { 25: { shiny: true } },
    notes: { 4: 'Trade with Sam' },
    notesAvailable: true,
    loading: false,
    isAdmin: false,
    saving: false,
    error: null,
    ...change,
  });
  render(<ChecklistPage user={{ uid: 'me', displayName: 'Me' } as User} />);
  return userEvent.setup();
}
const button = (name: string | RegExp) => screen.getByRole('button', { name });

beforeEach(() => {
  vi.mocked(setVariant).mockResolvedValue();
  vi.mocked(saveNote).mockResolvedValue();
});

it('shows cards by default and toggles one variant either way', async () => {
  const user = show();
  await user.click(button('Lucky pikachu'));
  expect(setVariant).toHaveBeenLastCalledWith({}, 'me', [25], 'lucky', true);
  await user.click(button('Shiny pikachu'));
  expect(setVariant).toHaveBeenLastCalledWith({}, 'me', [25], 'shiny', false);
});

it('bulk mode ticks only the selected ones still missing, and can undo', async () => {
  const user = show();
  await user.click(button('Bulk mode'));
  await user.click(button('Select pikachu'));
  await user.click(button('Select bulbasaur'));
  await user.click(button('Tick selected as Shiny'));
  expect(setVariant).toHaveBeenLastCalledWith({}, 'me', [1], 'shiny', true, expect.any(Function));
  expect(screen.queryByRole('toolbar')).not.toBeInTheDocument();
  await user.click(await screen.findByRole('button', { name: 'Undo' }));
  expect(setVariant).toHaveBeenLastCalledWith({}, 'me', [1], 'shiny', false);
});

it('drops the selection when filters change', async () => {
  const user = show();
  await user.click(button('Bulk mode'));
  await user.click(button('Select all 4'));
  expect(screen.getByText('4 selected')).toBeInTheDocument();
  await user.type(screen.getByRole('searchbox'), 'pika');
  expect(screen.queryByText(/selected$/)).not.toBeInTheDocument();
});

it('ticks a whole generation after confirmation, ignoring filters', async () => {
  const user = show();
  await user.type(screen.getByRole('searchbox'), 'pika');
  await user.click(button('Tick a generation'));
  const dialog = within(screen.getByRole('dialog'));
  await user.selectOptions(dialog.getByLabelText('Variant'), 'Shiny');
  expect(dialog.getByText(/2 of 3 Pokémon will be ticked as Shiny/)).toBeInTheDocument();
  expect(setVariant).not.toHaveBeenCalled();
  await user.click(dialog.getByRole('button', { name: 'Tick 2 Pokémon' }));
  expect(setVariant).toHaveBeenCalledExactlyOnceWith({}, 'me', [1, 4], 'shiny', true, expect.any(Function));
  await user.click(await screen.findByRole('button', { name: 'Undo' }));
  expect(setVariant).toHaveBeenLastCalledWith({}, 'me', [1, 4], 'shiny', false);
});

it('opens the generation dialog from the progress list', async () => {
  const user = show();
  await user.click(within(screen.getByRole('region', { name: 'Progress' })).getByRole('button', { name: /^Lucky\s*0/ }));
  await user.click(button('Tick all Johto'));
  expect(screen.getByText(/1 of 1 Pokémon will be ticked as Lucky/)).toBeInTheDocument();
});

it('edits an existing note', async () => {
  const user = show();
  await user.click(button('Edit note for charmander'));
  const box = screen.getByLabelText('Note');
  expect(box).toHaveValue('Trade with Sam');
  await user.clear(box);
  await user.type(box, 'Done');
  await user.click(button('Save note'));
  expect(saveNote).toHaveBeenCalledWith({}, 'me', 4, 'Done');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('disables notes while the rules refuse them', () => {
  show({ notesAvailable: false, notes: {} });
  expect(button('Add note for pikachu')).toBeDisabled();
});

it('hides the sync button from everyone but admins', () => {
  show();
  expect(screen.queryByRole('button', { name: 'Sync Pokédex' })).not.toBeInTheDocument();
});

it('lets an admin sync, and reports the result or the failure', async () => {
  vi.mocked(syncPokedex).mockResolvedValueOnce(3).mockRejectedValueOnce(new Error('PokéAPI is down'));
  const user = show({ isAdmin: true });
  await user.click(button('Sync Pokédex'));
  expect(syncPokedex).not.toHaveBeenCalled();
  await user.click(button('Start sync'));
  expect(await screen.findByText('Added 3 Pokémon.')).toBeInTheDocument();
  await user.click(button('Start sync'));
  expect(await screen.findByRole('alert')).toHaveTextContent('PokéAPI is down');
});

it('reports a refused save and withdraws its undo', async () => {
  vi.mocked(setVariant).mockRejectedValueOnce(new Error('permission-denied'));
  const user = show();
  await user.click(button('Bulk mode'));
  await user.click(button('Select bulbasaur'));
  await user.click(button('Tick selected as Normal'));
  expect(await screen.findByRole('alert')).toHaveTextContent('permission-denied');
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument());
});

it('shows progress, and offers Undo only once everything is saved', async () => {
  let finish = () => {};
  vi.mocked(setVariant).mockImplementationOnce((_db, _uid, _ids, _variant, _value, onProgress) => {
    onProgress?.(2);
    return new Promise((resolve) => (finish = resolve));
  });
  const user = show();
  await user.click(button('Tick a generation'));
  await user.click(button('Tick 3 Pokémon'));
  expect(screen.getByText('Saving 2 of 3 Pokémon as Normal in Kanto…')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
  finish();
  expect(await screen.findByText('Ticked 3 Pokémon as Normal in Kanto.')).toBeInTheDocument();
  expect(button('Undo')).toBeInTheDocument();
});

it('names what was refused and undoes only what was saved', async () => {
  vi.mocked(setVariant).mockRejectedValueOnce(new PartialSaveError([4], new Error('permission-denied')));
  const user = show();
  await user.click(button('Tick a generation'));
  await user.click(button('Tick 3 Pokémon'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not save for charmander: permission-denied');
  expect(screen.getByText('Ticked 2 of 3 Pokémon as Normal in Kanto.')).toBeInTheDocument();
  await user.click(await screen.findByRole('button', { name: 'Undo' }));
  expect(setVariant).toHaveBeenLastCalledWith({}, 'me', [1, 25], 'normal', false);
});

it('does not show an unticked checklist while loading', () => {
  show({ loading: true });
  expect(screen.getByText('Loading your checklist…')).toBeInTheDocument();
  expect(screen.queryByRole('list', { name: 'Pokémon' })).not.toBeInTheDocument();
});
