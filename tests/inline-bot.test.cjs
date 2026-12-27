const test = require('node:test');
const assert = require('node:assert/strict');
const { makeResult } = require('../inline-bot.cjs');

test('inline result contains a shareable message and Mini App button', () => {
  const result = makeResult();
  assert.equal(result.type, 'article');
  assert.ok(result.input_message_content.message_text.includes('Лера'));
  const button = result.reply_markup.inline_keyboard[0][0];
  assert.equal(button.url, 'https://t.me/lerahappynewyearbot?startapp');
  assert.ok(button.text.includes('Открыть'));
});
