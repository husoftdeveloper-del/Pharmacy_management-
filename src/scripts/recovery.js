import {api} from './api.js';
import {t} from './i18n.js';
import {icon} from '../components/ui.js';

/* Getting back into an account on a computer that has no email address.
   The owner's rule: a customer who forgets the password must be able to recover
   it themselves. There is no mail server to send a link through, so the proof is
   one of two things the person can really have:

     1. the answer to the question that account chose when it was made, or
     2. the Serial key this pharmacy was installed with - the code the owner
        already keeps, which proves this is the shop's own computer.

   The new password is written by the same service call the Users tab uses, so
   the rule for what a password may be never drifts. Nothing else about the
   account, the sales or the medicines is touched. */
const field = (label, control, hint = '') =>
  '<label class="field"><span>' + label + '</span>' + control + (hint ? '<small>' + hint + '</small>' : '') + '</label>';

// One panel, two steps. Step one asks who you are; step two asks for the proof
// and the new password. The sign-in form is hidden, not destroyed, so Back puts
// the screen exactly as it was.
export function recoveryScreen(onBack){
  const form = document.querySelector('#auth-form');
  if(!form) return;
  const wrap = form.closest('.auth-form-wrap');
  const title = wrap.querySelector('h2');
  const eyebrow = wrap.querySelector('.eyebrow');
  const intro = wrap.querySelector('p');
  const previous = { title: title.textContent, eyebrow: eyebrow.textContent, intro: intro.textContent };

  form.hidden = true;
  const panel = document.createElement('div');
  panel.className = 'auth-recover';
  form.after(panel);

  const back = () => {
    panel.remove();
    form.hidden = false;
    title.textContent = previous.title;
    eyebrow.textContent = previous.eyebrow;
    intro.textContent = previous.intro;
    if(typeof onBack === 'function') onBack();
  };

  let account = null;
  let mode = 'question';

  const stepOne = () => {
    title.textContent = t('recoverTitle');
    eyebrow.textContent = t('forgotPassword');
    intro.textContent = t('recoverIntro');
    panel.innerHTML =
      field(t('recoverUsername'), '<input name="username" required minlength="3" maxlength="40" autocomplete="username" spellcheck="false">') +
      '<div class="form-error" role="alert"></div>' +
      '<div class="form-footer"><button class="btn btn-primary" type="button" data-find><span>' + t('recoverFind') + '</span>' + icon('arrow',18) + '</button></div>' +
      '<button class="auth-forgot" type="button" data-back>' + icon('arrow',14) + '<span>' + t('recoverBackToSignIn') + '</span></button>';
    panel.querySelector('[data-back]').onclick = back;
    const input = panel.querySelector('[name=username]');
    const submit = async () => {
      const error = panel.querySelector('.form-error');
      error.textContent = '';
      const username = input.value.trim();
      if(username.length < 3){ error.textContent = t('recoverAccountNotFound'); return; }
      const button = panel.querySelector('[data-find]');
      button.disabled = true;
      try{
        account = await api('resetLookup', { username });
        stepTwo();
      }catch(failure){
        error.textContent = failure.message;
        button.disabled = false;
      }
    };
    panel.querySelector('[data-find]').onclick = submit;
    input.onkeydown = event => { if(event.key === 'Enter'){ event.preventDefault(); submit(); } };
    input.focus();
  };

  const stepTwo = () => {
    title.textContent = t('recoverTitle');
    intro.textContent = '';
    mode = account.question ? 'question' : 'owner';
    panel.innerHTML =
      '<div class="auth-recover-who">' + icon('users',15) + '<span>' + account.name + ' · ' + account.username + '</span></div>' +
      (account.question ? '<div class="auth-recover-question"><small>' + t('recoverQuestion') + '</small><strong></strong></div>' : '<p class="auth-recover-note">' + t('recoverNoQuestion') + '</p>') +
      '<div data-part-question>' + field(t('recoverAnswer'), '<input name="answer" autocomplete="off" maxlength="60">') + '</div>' +
      '<div data-part-owner>' + field(t('recoverOwner'), '<input name="ownerKey" autocomplete="off" maxlength="80" spellcheck="false">', t('recoverOwnerHint')) + '</div>' +
      (account.question ? '<button class="auth-forgot" type="button" data-switch>' + icon('key',14) + '<span></span></button>' : '') +
      field(t('recoverNewPassword'), '<input name="password" type="password" autocomplete="new-password" minlength="6" maxlength="128">') +
      field(t('recoverRepeat'), '<input name="repeat" type="password" autocomplete="new-password" minlength="6" maxlength="128">') +
      '<div class="form-error" role="alert"></div>' +
      '<div class="form-footer"><button class="btn btn-primary" type="button" data-save><span>' + t('recoverSubmit') + '</span>' + icon('check',18) + '</button></div>' +
      '<button class="auth-forgot" type="button" data-restart>' + icon('arrow',14) + '<span>' + t('recoverStartAgain') + '</span></button>';
    const question = panel.querySelector('.auth-recover-question strong');
    if(question) question.textContent = account.question;
    const answerPart = panel.querySelector('[data-part-question]');
    const ownerPart = panel.querySelector('[data-part-owner]');
    const switchButton = panel.querySelector('[data-switch]');
    const paintMode = () => {
      const byQuestion = mode === 'question';
      answerPart.hidden = !byQuestion;
      ownerPart.hidden = byQuestion;
      if(switchButton) switchButton.querySelector('span').textContent = byQuestion ? t('recoverOwner') : t('recoverQuestionMode');
      (byQuestion ? panel.querySelector('[name=answer]') : panel.querySelector('[name=ownerKey]'))?.focus();
    };
    if(switchButton) switchButton.onclick = () => { mode = mode === 'question' ? 'owner' : 'question'; paintMode(); };
    panel.querySelector('[data-restart]').onclick = () => { account = null; stepOne(); };
    panel.querySelector('[data-save]').onclick = async () => {
      const error = panel.querySelector('.form-error');
      error.textContent = '';
      const password = panel.querySelector('[name=password]').value;
      const repeat = panel.querySelector('[name=repeat]').value;
      if(password.length < 6){ error.textContent = t('recoverPasswordShort'); return; }
      if(password !== repeat){ error.textContent = t('recoverNotSame'); return; }
      const payload = { username: account.username, password, mode };
      if(mode === 'question'){
        payload.answer = panel.querySelector('[name=answer]').value;
        if(!payload.answer.trim()){ error.textContent = t('recoverAnswerRequired'); return; }
      }else{
        payload.ownerKey = panel.querySelector('[name=ownerKey]').value;
        if(!payload.ownerKey.trim()){ error.textContent = t('recoverOwnerRequired'); return; }
      }
      const button = panel.querySelector('[data-save]');
      button.disabled = true;
      try{
        await api('resetPassword', payload);
        done();
      }catch(failure){
        error.textContent = failure.message;
        button.disabled = false;
      }
    };
    paintMode();
  };

  const done = () => {
    title.textContent = t('recoverTitle');
    eyebrow.textContent = t('welcomeBack');
    intro.textContent = t('recoverDone');
    panel.innerHTML =
      '<div class="auth-recover-done">' + icon('check',22) + '<p>' + t('recoverDone') + '</p>' +
      '<div class="form-footer"><button class="btn btn-primary" type="button" data-back><span>' + t('recoverBackToSignIn') + '</span>' + icon('arrow',18) + '</button></div></div>';
    panel.querySelector('[data-back]').onclick = back;
  };

  stepOne();
  return back;
}
