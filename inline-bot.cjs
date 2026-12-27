// Run with BOT_TOKEN set in the environment. Never put the token in this file.
const BOT_USERNAME = 'lerahappynewyearbot';
const APP_URL = 'https://t.me/' + BOT_USERNAME + '?startapp';

function makeResult() {
  return {
    type: 'article',
    id: 'new-year-card',
    title: '🎄 Открытка для Леры',
    description: 'Новогодняя фотомозаика с кнопкой',
    input_message_content: {
      message_text: '🎄 Лера, для тебя новогодняя открытка!\nНажми на кнопку, чтобы открыть её.'
    },
    reply_markup: {
      inline_keyboard: [[{ text: '🎁 Открыть открытку', url: APP_URL }]]
    }
  };
}

async function run() {
  const token = process.env.BOT_TOKEN;
  if (!token) {
    console.error('Укажите BOT_TOKEN в переменной окружения.');
    process.exitCode = 1;
    return;
  }
  async function api(method, payload = {}) {
    const response = await fetch('https://api.telegram.org/bot' + token + '/' + method, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(45000)
    });
    const data = await response.json();
    if (!data.ok) {
      const error = new Error('Telegram API error ' + (data.error_code || response.status));
      error.code = data.error_code || response.status;
      throw error;
    }
    return data.result;
  }
  try {
    const me = await api('getMe');
    if (me.username?.toLowerCase() !== BOT_USERNAME) {
      console.error('Токен принадлежит другому боту. Проверьте BOT_TOKEN.');
      process.exitCode = 1;
      return;
    }
    const webhook = await api('getWebhookInfo');
    if (webhook.url) {
      console.error('У бота уже настроен webhook. Остановите прежний обработчик перед запуском polling.');
      process.exitCode = 1;
      return;
    }
    console.log('Inline-бот @' + me.username + ' запущен.');
  } catch (error) {
    console.error('Не удалось подключиться к Telegram' + (error.code ? ' (код ' + error.code + ')' : '') + '. Проверьте токен и соединение.');
    process.exitCode = 1;
    return;
  }
  let offset = 0;
  while (true) {
    try {
      const updates = await api('getUpdates', { offset, timeout: 30, allowed_updates: ['inline_query'] });
      for (const update of updates) {
        if (update.inline_query) {
          try {
            await api('answerInlineQuery', {
              inline_query_id: update.inline_query.id,
              results: [makeResult()],
              cache_time: 30
            });
          } catch (error) {
            console.error('Не удалось ответить на запрос' + (error.code ? ' (код ' + error.code + ')' : '') + '.');
          }
        }
        offset = update.update_id + 1;
      }
    } catch (error) {
      if (error.code === 409 || error.code === 401) {
        console.error('Polling остановлен. Проверьте токен и отсутствие другого запущенного обработчика.');
        process.exitCode = 1;
        return;
      }
      console.error('Ошибка соединения. Повтор через 5 секунд.');
      await new Promise(resolve => setTimeout(resolve, 5000));
    }
  }
}

if (require.main === module) run();
module.exports = { makeResult };
