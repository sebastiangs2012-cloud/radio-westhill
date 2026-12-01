import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COMMENT_LIMITS,
  formatRelativeCommentTime,
  getAuthorInitials,
  validateAndNormalizeCommentInput,
} from './commentsLogic';

test('validateAndNormalizeCommentInput enforces required name and message bounds', () => {
  const emptyName = validateAndNormalizeCommentInput('   ', 'Hola cabina');
  assert.equal(emptyName.ok, false);

  const emptyMsg = validateAndNormalizeCommentInput('Sofía', '   \n  ');
  assert.equal(emptyMsg.ok, false);

  const tooLongName = validateAndNormalizeCommentInput('A'.repeat(COMMENT_LIMITS.authorNameMax + 1), 'Hola');
  assert.equal(tooLongName.ok, false);

  const tooLongMsg = validateAndNormalizeCommentInput('Sofía', 'X'.repeat(COMMENT_LIMITS.messageMax + 1));
  assert.equal(tooLongMsg.ok, false);

  const valid = validateAndNormalizeCommentInput('  María   López ', '  Excelente episodio! \r\n Saludos ', {
    episodeCode: ' 801-2 ',
    episodeTitle: '  Mi   Podcast Especial  ',
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.authorName, 'María López');
    assert.equal(valid.data.message, 'Excelente episodio! \n Saludos');
    assert.equal(valid.data.episodeCode, '801-2');
    assert.equal(valid.data.episodeTitle, 'Mi Podcast Especial');
  }
});

test('getAuthorInitials and formatRelativeCommentTime format listener metadata cleanly', () => {
  assert.equal(getAuthorInitials('María López'), 'ML');
  assert.equal(getAuthorInitials('Carlos'), 'CA');
  assert.equal(getAuthorInitials(''), 'RW');

  const now = 1_750_000_000_000;
  assert.equal(formatRelativeCommentTime(now - 10_000, now), 'Ahora');
  assert.equal(formatRelativeCommentTime(now - 5 * 60_000, now), 'Hace 5 min');
  assert.equal(formatRelativeCommentTime(now - 3 * 3600_000, now), 'Hace 3 h');
  assert.equal(formatRelativeCommentTime(now - 26 * 3600_000, now), 'Ayer');
});
