import { el, run } from './ui.js';
import { editor, line } from './planner/fields.js';

const pendingKey = 'mvo-local-password-recovery';

export function testAccessEnabled(requested, location) {
  return requested === true && ['http:','https:'].includes(location.protocol) &&
    ['127.0.0.1','localhost','[::1]'].includes(location.hostname);
}

export function testAccessPanel(auth, loginForm, say, {allowSignup = true} = {}) {
  const panel = el('div',null,'test-access');
  const controls = el('div',null,'test-access-links');
  const screen = el('div');
  const redirectTo = new URL(location.pathname,location.origin).href;
  const loginHeading = loginForm.previousElementSibling;
  let mode;

  function show(next) {
    mode = next;
    loginForm.hidden = Boolean(mode);
    loginHeading.hidden = Boolean(mode);
    controls.hidden = Boolean(mode);
    screen.replaceChildren();
    loginForm.closest('section')?.setAttribute('aria-labelledby',mode ? 'test-access-heading' : 'access-heading');
    if (!mode) return;
    const title = el('h2',{signup:'Criar conta de teste',request:allowSignup ? 'Recuperar senha de teste' : 'Recuperar senha',recover:'Escolher nova senha'}[mode]);
    title.id = 'test-access-heading';
    const email = line('E-mail da conta','email','email','required autocomplete="email"');
    const password = line('Nova senha','password','password','required minlength="12" autocomplete="new-password"');
    const form = editor(mode === 'signup' ? email + password : mode === 'request' ? email : password,
      {signup:'Criar conta',request:'Enviar link de recuperação',recover:'Salvar nova senha'}[mode],{},async data => {
        if (next === 'signup') {
          const {error} = await auth.signUp({email:data.email.trim(),password:data.password,options:{emailRedirectTo:redirectTo}});
          if (error && !['user_already_exists','email_exists'].includes(error.code)) {
            say('Não foi possível solicitar a conta. Confira os dados e tente novamente.');
            return;
          }
          say('Solicitação recebida. Confira a caixa de entrada de teste se houver uma confirmação.');
        } else if (next === 'request') {
          await auth.resetPasswordForEmail(data.email.trim(),{redirectTo});
          say(allowSignup ? 'Se houver uma conta apta, o link será enviado à caixa de entrada de teste.' : 'Se houver uma conta apta, confira seu e-mail.');
        } else {
          const {error} = await auth.updateUser({password:data.password});
          if (error) {
            say('Não foi possível trocar a senha. Solicite outro link se este tiver expirado.');
            return;
          }
          const {error:logoutError} = await auth.signOut({scope:'local'});
          if (logoutError) {
            say('Senha atualizada. Encerre a sessão de recuperação antes de entrar novamente.');
            return;
          }
          sessionStorage.removeItem(pendingKey);
          say('Senha atualizada. Entre com a nova senha.');
        }
        show(null);
      });
    const back = el('button',mode === 'recover' ? 'Cancelar recuperação' : 'Voltar para entrar','quiet');
    back.type = 'button';
    back.onclick = () => run(back,async () => {
      if (mode === 'recover') {
        const {error} = await auth.signOut({scope:'local'});
        if (error) throw error;
        sessionStorage.removeItem(pendingKey);
      }
      show(null);
      loginForm.elements.email.focus();
    });
    screen.append(title,form,back);
    form.querySelector('input').focus();
  }

  for (const [key,label] of [...(allowSignup ? [['signup','Criar conta de teste']] : []),['request','Esqueci minha senha']]) {
    const button = el('button',label,'quiet');
    button.type = 'button';
    button.onclick = () => show(key);
    controls.append(button);
  }
  panel.append(controls,screen);
  loginForm.after(panel);
  return {
    recover(id) {
      sessionStorage.setItem(pendingKey,id);
      show('recover');
    },
    isRecovering(id) { return Boolean(id && sessionStorage.getItem(pendingKey) === id); },
    reset() {
      sessionStorage.removeItem(pendingKey);
      show(null);
    },
  };
}
