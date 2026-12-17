import { mount } from './app.js';
import { connect } from './client.js';
import { deployment } from './deployment.js';

try {
  mount(await connect(), deployment.product, {welcome:true});
} catch {
  const status = document.getElementById('status');
  status.textContent = 'Não foi possível iniciar a conexão. Atualize a página para tentar novamente.';
}
