(() => {
  const form = document.querySelector('#press-form');
  if (!form) return;

  const status = document.querySelector('#press-form-status');
  const material = form.elements.permission_material;
  const submit = form.querySelector('[type="submit"]');
  const endpoint = 'https://ys-press-contact.ysgoldt.workers.dev';
  let sending = false;

  function updateSections() {
    const type = form.elements.request_type.value;
    form.querySelectorAll('[data-request-section]').forEach((section) => {
      const active = section.dataset.requestSection === type;
      section.hidden = !active;
      section.disabled = !active;
    });

    form.querySelectorAll('[data-material-section]').forEach((section) => {
      const active = type === 'permission' &&
        (material.value === 'both' || material.value === section.dataset.materialSection);
      section.hidden = !active;
      section.querySelectorAll('input, select, textarea').forEach((field) => {
        field.disabled = !active;
      });
    });
    form.querySelector('[data-shipping-section]').hidden =
      type !== 'review' || !['physical', 'either'].includes(form.elements.review_format.value);
    document.querySelector('#press-message-label').textContent =
      ['interview', 'permission', 'review', 'appearance'].includes(type)
        ? 'Anything else you would like to share?'
        : 'Your message *';
    form.elements.message.required = !type || type === 'other';
  }

  form.addEventListener('change', () => {
    updateSections();
    status.textContent = '';
  });
  form.addEventListener('input', () => { status.textContent = ''; });
  form.addEventListener('reset', () => queueMicrotask(updateSections));
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (sending || !form.reportValidity()) return;
    const data = Object.fromEntries(new FormData(form));
    if (!data['cf-turnstile-response']) {
      status.textContent = 'Please complete the spam check before sending. If it does not load, email hello@ysgoldt.com.';
      return;
    }
    sending = true;
    submit.disabled = true;
    submit.textContent = 'Sending…';
    status.textContent = 'Sending your enquiry…';
    const enabledFields = [...form.querySelectorAll('input, select, textarea')]
      .filter(field => !field.matches(':disabled'));
    enabledFields.forEach(field => { field.disabled = true; });
    let accepted = false;
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
        credentials: 'omit'
      });
      const result = await response.json();
      if (!response.ok || result.ok !== true) {
        throw new Error(result.error || 'Unable to send right now. Please try again or email hello@ysgoldt.com.');
      }
      accepted = true;
      status.textContent = 'Thank you. Your enquiry has been sent.';
    } catch (error) {
      status.textContent = error instanceof TypeError
        ? 'We could not confirm delivery. Your details are still here. Please check your connection or email hello@ysgoldt.com.'
        : (error.message || 'Unable to send right now. Please email hello@ysgoldt.com.');
    } finally {
      enabledFields.forEach(field => { field.disabled = false; });
      if (accepted) form.reset();
      if (window.turnstile) window.turnstile.reset();
      sending = false;
      submit.disabled = false;
      submit.textContent = 'Send enquiry';
    }
  });

  updateSections();
  form.hidden = false;
})();
