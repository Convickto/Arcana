import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPresenceList,
  cancelChallenge,
  CHALLENGE_TTL_MS,
  createChallenge,
  createLobbyRegistryState,
  pruneExpiredChallenges,
  removePlayerFromLobby,
  respondToChallenge
} from './lobbyPresence';

test('buildPresenceList excludes self, marks challenged players busy, and sorts available first', () => {
  const state = createLobbyRegistryState();
  state.players.set('p1', { playerId: 'p1', nickname: 'Alice', level: 2, status: 'available' });
  state.players.set('p2', { playerId: 'p2', nickname: 'Bruno', level: 4, status: 'queueing' });
  state.players.set('p3', { playerId: 'p3', nickname: 'Carlos', level: 1, status: 'available' });
  state.players.set('p4', { playerId: 'p4', nickname: 'Diana', level: 5, status: 'busy' });

  const initial = buildPresenceList(state, 'p1');
  assert.deepEqual(
    initial.map((p) => `${p.nickname}:${p.status}`),
    ['Carlos:available', 'Bruno:queueing', 'Diana:busy']
  );

  const created = createChallenge(state, 'p1', 'p3', 'ch-1', 1000);
  assert.equal(created.ok, true);

  const afterChallenge = buildPresenceList(state, 'p2');
  assert.equal(afterChallenge.find((p) => p.playerId === 'p1')?.status, 'busy');
  assert.equal(afterChallenge.find((p) => p.playerId === 'p3')?.status, 'busy');
});

test('createChallenge blocks self-challenge, double challenges, and offline/busy targets', () => {
  const state = createLobbyRegistryState();
  state.players.set('p1', { playerId: 'p1', nickname: 'Alice', level: 1, status: 'available' });
  state.players.set('p2', { playerId: 'p2', nickname: 'Bruno', level: 2, status: 'available' });
  state.players.set('p3', { playerId: 'p3', nickname: 'Carlos', level: 3, status: 'busy' });

  assert.equal(createChallenge(state, 'p1', 'p1', 'c0', 100).ok, false);
  assert.equal(createChallenge(state, 'p1', 'missing', 'c1', 100).ok, false);
  assert.equal(createChallenge(state, 'p1', 'p3', 'c2', 100).ok, false);

  const first = createChallenge(state, 'p1', 'p2', 'c3', 100);
  assert.equal(first.ok, true);
  assert.equal(createChallenge(state, 'p1', 'p2', 'c4', 200).ok, false);
  assert.equal(createChallenge(state, 'p2', 'p1', 'c5', 200).ok, false);
});

test('respondToChallenge handles accept, decline, wrong responder, and expiry cleanly', () => {
  const state = createLobbyRegistryState();
  state.players.set('p1', { playerId: 'p1', nickname: 'Alice', level: 1, status: 'available' });
  state.players.set('p2', { playerId: 'p2', nickname: 'Bruno', level: 2, status: 'available' });

  const ch1 = createChallenge(state, 'p1', 'p2', 'ch-accept', 1000);
  assert.equal(ch1.ok, true);
  assert.equal(respondToChallenge(state, 'p1', 'ch-accept', true, 1200).ok, false);

  const accepted = respondToChallenge(state, 'p2', 'ch-accept', true, 1500);
  assert.equal(accepted.ok, true);
  if (accepted.ok) assert.equal(accepted.accepted, true);
  assert.equal(state.players.get('p1')?.status, 'busy');
  assert.equal(state.players.get('p2')?.status, 'busy');

  // Reset to available for decline + expiry checks
  state.players.get('p1')!.status = 'available';
  state.players.get('p2')!.status = 'available';

  createChallenge(state, 'p1', 'p2', 'ch-decline', 2000);
  const declined = respondToChallenge(state, 'p2', 'ch-decline', false, 2500);
  assert.equal(declined.ok, true);
  if (declined.ok) assert.equal(declined.accepted, false);
  assert.equal(state.challenges.size, 0);

  createChallenge(state, 'p1', 'p2', 'ch-expire', 3000);
  const late = respondToChallenge(state, 'p2', 'ch-expire', true, 3000 + CHALLENGE_TTL_MS);
  assert.equal(late.ok, false);
  if (!late.ok) assert.ok(late.expired);
});

test('cancelChallenge, pruneExpiredChallenges, and removePlayerFromLobby release players safely', () => {
  const state = createLobbyRegistryState();
  state.players.set('p1', { playerId: 'p1', nickname: 'Alice', level: 1, status: 'available' });
  state.players.set('p2', { playerId: 'p2', nickname: 'Bruno', level: 2, status: 'available' });

  createChallenge(state, 'p1', 'p2', 'ch-cancel', 100);
  assert.equal(cancelChallenge(state, 'p2', 'ch-cancel'), null);
  assert.ok(cancelChallenge(state, 'p1', 'ch-cancel'));
  assert.equal(state.challenges.size, 0);

  createChallenge(state, 'p1', 'p2', 'ch-prune', 100);
  assert.equal(pruneExpiredChallenges(state, 100 + CHALLENGE_TTL_MS - 1).length, 0);
  assert.equal(pruneExpiredChallenges(state, 100 + CHALLENGE_TTL_MS).length, 1);

  createChallenge(state, 'p1', 'p2', 'ch-dc', 500);
  const affected = removePlayerFromLobby(state, 'p2');
  assert.equal(affected.length, 1);
  assert.equal(affected[0].fromPlayerId, 'p1');
  assert.equal(state.players.has('p2'), false);
  assert.equal(state.challenges.size, 0);
});
