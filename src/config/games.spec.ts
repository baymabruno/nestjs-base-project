import { servesGame } from './games.js';

describe('servesGame', () => {
  it('serves every game without GAME: a single container', () => {
    expect(servesGame('dota2', {})).toBe(true);
    expect(servesGame('battlefield-6', { GAME: '' })).toBe(true);
  });

  it('serves only the game of a container per game', () => {
    expect(servesGame('dota2', { GAME: 'dota2' })).toBe(true);
    expect(servesGame('battlefield-6', { GAME: 'dota2' })).toBe(false);
  });
});
