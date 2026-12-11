import { mount } from './app.js';
import { connect } from './client.js';

try {
  mount(await connect());
} catch {
  const status = document.getElementById('status');
  status.textContent = 'Não foi possível iniciar a conexão. Atualize a página para tentar novamente.';
}
