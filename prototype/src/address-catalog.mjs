// Fixtures reservadas ao laboratório. Nenhum endereço real é consultado.
const citiesByRegion = {
  SP: ['Campinas', 'Planalto'],
  PR: ['Curitiba', 'Planalto'],
  PE: ['Recife'],
};
const addresses = {
  '00000001': { region: 'SP', city: 'Campinas', street: 'Rua do Ensaio', district: 'Jardim da Aurora' },
  '00000002': { region: 'PR', city: 'Planalto' },
  '00000003': { region: 'SP', city: 'Planalto', street: 'Rua da Partitura', district: 'Vila do Palco' },
};
const isBrazil = country => /^br(?:asil)?$/i.test(country.trim());
const cepKey = text => /^\d{5}-?\d{3}$/.test(text.trim()) ? text.trim().replace('-', '') : '';

export function useAddressCatalog(form) {
  const field = key => form.querySelector('[data-catalog-key="' + key + '"]');
  const country = field('country');
  const postal = field('postalCode');
  const region = field('region');
  const city = field('city');
  const regions = form.querySelector('[data-address-regions]');
  const cities = form.querySelector('[data-address-cities]');
  const status = form.querySelector('[data-cep-status]');
  const apply = form.querySelector('[data-cep-apply]');
  let timer;
  let suggestion;
  const showStatus = text => {
    status.hidden = !text;
    status.textContent = text;
  };
  const refreshLists = () => {
    const brazil = isBrazil(country.value);
    postal.previousElementSibling.textContent = brazil ? 'CEP' : 'Código postal';
    region.previousElementSibling.textContent = brazil ? 'Estado (UF)' : 'Estado ou região';
    const attach = (input, list) => brazil ? input.setAttribute('list', list.id) : input.removeAttribute('list');
    attach(region, regions);
    attach(city, cities);
    cities.replaceChildren(...(citiesByRegion[region.value.trim().toUpperCase()] ?? []).map(name => new Option(name)));
  };
  const useSuggestion = (entry, announce = true) => {
    for (const [key, value] of Object.entries(entry)) field(key).value = value;
    refreshLists();
    suggestion = null;
    apply.hidden = true;
    showStatus(announce ? 'Endereço sugerido aplicado. Você pode editar os campos.' : '');
  };
  const lookup = () => {
    clearTimeout(timer);
    suggestion = null;
    apply.hidden = true;
    showStatus('');
    const key = cepKey(postal.value);
    if (!isBrazil(country.value) || !key) return;
    showStatus('Buscando no catálogo de teste…');
    timer = setTimeout(() => {
      if (!form.isConnected || !form.closest('dialog')?.open || !isBrazil(country.value) || key !== cepKey(postal.value)) return;
      const entry = addresses[key];
      if (!entry) {
        showStatus(key === '00000004' ? 'Consulta indisponível. Preencha o endereço manualmente.' :
          'CEP fora do catálogo de teste. Preencha o endereço manualmente.');
        return;
      }
      if (Object.entries(entry).some(([key, value]) => field(key).value.trim() && field(key).value.trim() !== value)) {
        suggestion = entry;
        showStatus('Há dados já preenchidos. A sugestão é ' + Object.values(entry).join(' · ') + '.');
        apply.hidden = false;
        return;
      }
      useSuggestion(entry, Boolean(entry.street));
      if (!entry.street) showStatus('CEP geral. Cidade e UF sugeridas. Complete o endereço manualmente se necessário.');
    }, 220);
  };
  regions.replaceChildren(...Object.keys(citiesByRegion).map(uf => new Option(uf)));
  refreshLists();
  form.addEventListener('input', ({ target }) => {
    if (target === region || target === country) refreshLists();
    if (target === postal || target === country) lookup();
  });
  apply.addEventListener('click', () => {
    if (!suggestion) return;
    useSuggestion(suggestion);
    field('street').focus({ preventScroll: true });
  });
}
