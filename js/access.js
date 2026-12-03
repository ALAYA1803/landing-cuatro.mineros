(function () {
  'use strict';
  const gate = document.querySelector('[data-access-gate]');
  const landing = document.querySelector('[data-landing]');
  const question = gate.querySelector('[data-access-question]');
  const denied = gate.querySelector('[data-access-denied]');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let leaving = false;

  async function enter() {
    leaving = true;
    landing.inert = true;
    landing.hidden = false;
    gate.inert = true;
    if (location.hash) history.replaceState(history.state, '', location.pathname + location.search);
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    if (!reduced.matches && typeof gate.animate === 'function') {
      gate.setAttribute('data-access-exiting', '');
      const exit = gate.animate([
        { transform: 'translateY(0)', maskPosition: 'center top', opacity: 1 },
        { transform: 'translateY(-44%)', maskPosition: 'center 70%', opacity: .82, offset: .62 },
        { transform: 'translateY(-100%)', maskPosition: 'center bottom', opacity: 0 }
      ], { duration: 950, easing: 'cubic-bezier(.55,.04,.24,1)', fill: 'forwards' });
      const content = gate.querySelector('.access-grid').animate([
        { transform: 'translateY(0)', opacity: 1 },
        { transform: 'translateY(-22px)', opacity: .82 }
      ], { duration: 950, easing: 'cubic-bezier(.55,.04,.24,1)', fill: 'forwards' });
      const finishEarly = event => {
        if (event.matches) {
          exit.finish();
          content.finish();
        }
      };
      reduced.addEventListener('change', finishEarly);
      try { await exit.finished; } catch { /* Complete the handoff if the animation is interrupted. */ }
      finally { reduced.removeEventListener('change', finishEarly); }
    }
    gate.hidden = true;
    gate.removeAttribute('data-access-exiting');
    landing.inert = false;
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    document.dispatchEvent(new Event('mineros:access-granted'));
    document.getElementById('contenido').focus({ preventScroll: true });
  }

  gate.addEventListener('click', event => {
    if (leaving) return;
    if (event.target.closest('[data-access-retry]')) {
      denied.hidden = true;
      question.hidden = false;
      question.querySelector('#access-question').focus();
      return;
    }
    const answer = event.target.closest('button[data-access-answer]')?.dataset.accessAnswer;
    if (answer === 'yes' && !question.hidden) enter();
    if (answer === 'no' && !question.hidden) {
      question.hidden = true;
      denied.hidden = false;
      denied.querySelector('p').focus();
    }
  });
}());
