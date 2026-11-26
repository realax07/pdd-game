const gate = document.querySelector('#gate');
const message = document.querySelector('#gate-message');
const login = document.querySelector('#gate-login');
const retry = document.querySelector('#gate-retry');
const container = document.querySelector('#app');

async function launch() {
  login.hidden = retry.hidden = true;
  message.textContent = 'Проверяем сессию автошколы…';
  try {
    const token = sessionStorage.getItem('session_token');
    const response = await fetch('./api/session', {
      method: 'POST', headers: token ? { 'X-Session-Token': token } : {},
    });
    if (response.status === 401) {
      const data = await response.json();
      login.href = data.login;
      login.hidden = false;
      message.textContent = 'Войдите в аккаунт автошколы, чтобы открыть игру.';
      return;
    }
    if (!response.ok) throw new Error('session');
    message.textContent = 'Загружаем город…';
    const { mount } = await import('./assets/app.mjs');
    container.hidden = false;
    await mount(container, await response.json(), token);
    gate.hidden = true;
  } catch (error) {
    console.error(error);
    container.hidden = true;
    message.textContent = 'Не удалось открыть игру. Проверьте подключение и попробуйте снова.';
    retry.hidden = false;
  }
}

retry.addEventListener('click', launch);
launch();
