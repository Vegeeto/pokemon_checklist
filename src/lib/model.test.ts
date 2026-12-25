import { describe, expect, it } from 'vitest';
import { chunk, countOwned, filterPokemon, generationFromId, isComplete, missingIds, NO_FILTERS, regionOf, type Checklist, type Filters } from './model';

const mon = (id: number, name: string) => ({ id, name, generation: generationFromId(id), sprite: '' });
const list = [mon(1, 'bulbasaur'), mon(25, 'pikachu'), mon(152, 'chikorita'), mon(10033, 'venusaur-mega')];
const all = { normal: true, shiny: true, lucky: true, perfect: true, luckyShiny: true, maxLevel: true };
const checklist: Checklist = { 1: all, 25: { shiny: true, normal: false } };
const ids = (f: Partial<Filters>) => filterPokemon(list, checklist, { 25: 'trade' }, { ...NO_FILTERS, ...f }).map((p) => p.id);

describe('filterPokemon', () => {
  it.each<[string, Partial<Filters>, number[]]>([
    ['nothing', {}, [1, 25, 152, 10033]],
    ['name, ignoring case', { search: ' PIKA ' }, [25]],
    ['exact number', { search: '#025' }, [25]],
    ['number range', { fromId: '2', toId: '200' }, [25, 152]],
    ['region', { region: 'Kanto' }, [1, 25]],
    ['forms', { region: 'Forms' }, [10033]],
    ['complete', { status: 'complete' }, [1]],
    ['incomplete', { status: 'incomplete' }, [25, 152, 10033]],
    ['owned variant', { variants: { shiny: 'owned' } }, [1, 25]],
    ['missing variant', { variants: { normal: 'missing' } }, [25, 152, 10033]],
    ['combined variants', { variants: { shiny: 'owned', normal: 'missing' } }, [25]],
    ['with notes', { withNotes: true }, [25]],
  ])('filters by %s', (_name, filter, expected) => expect(ids(filter)).toEqual(expected));
});

it('counts owned and lists missing', () => {
  expect(countOwned(list, checklist, 'shiny')).toBe(2);
  expect(missingIds(list, checklist, 'normal')).toEqual([25, 152, 10033]);
});

it('needs all six variants to be complete', () => {
  expect(isComplete(all)).toBe(true);
  expect(isComplete({ ...all, lucky: false })).toBe(false);
  expect(isComplete(undefined)).toBe(false);
});

it.each([[151, 'Kanto'], [152, 'Johto'], [1025, 'Paldea'], [1026, 'Future Generations'], [10001, 'Future Generations']])(
  'stores generation of %i as %s', (id, name) => expect(generationFromId(id)).toBe(name));

it('shows alternate forms as their own region', () => expect(regionOf(mon(10001, 'x'))).toBe('Forms'));
it('splits into chunks', () => expect(chunk([1, 2, 3], 2)).toEqual([[1, 2], [3]]));
